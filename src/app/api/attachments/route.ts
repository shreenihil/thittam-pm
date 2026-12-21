import { NextResponse } from 'next/server';
import path from 'path';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkProjectAccess } from '@/lib/permissions';
import { SAFE_USER_SELECT } from '@/lib/safeUser';
import { applyRateLimit } from '@/lib/rateLimit';
import { generateStorageKey, storeFile, validateUpload } from '@/lib/storage';
import { SECURITY_HEADERS } from '@/lib/security';

export async function POST(req: Request) {
  try {
    const rateLimit = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'attachments_post' });
    if (!rateLimit.isAllowed) return rateLimit.response!;

    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
    if (session.role === 'VIEWER') {
      return NextResponse.json({ error: 'Forbidden: Viewers cannot upload attachments' }, { status: 403, headers: SECURITY_HEADERS });
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const projectId = (formData.get('projectId') as string | null)?.trim() || null;
    const taskId = (formData.get('taskId') as string | null)?.trim() || null;

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400, headers: SECURITY_HEADERS });
    }

    const originalName = path.basename(file.name || 'file');
    const validation = validateUpload(originalName, file.type, file.size);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400, headers: SECURITY_HEADERS });
    }

    let targetProjectId = projectId;
    if (taskId) {
      const task = await db.task.findUnique({ where: { id: taskId }, select: { projectId: true } });
      if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404, headers: SECURITY_HEADERS });
      if (!targetProjectId) targetProjectId = task.projectId;
    }

    if (targetProjectId) {
      const access = await checkProjectAccess(session, targetProjectId);
      if (!access.hasAccess) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });
    } else if (session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Attachments must be associated with a project or task' }, { status: 400, headers: SECURITY_HEADERS });
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const storageKey = generateStorageKey(validation.safeExt);
    const backend = await storeFile(storageKey, fileBuffer, validation.normalizedMime);

    const attachment = await db.attachment.create({
      data: {
        projectId: targetProjectId,
        taskId,
        fileName: originalName.slice(0, 180),
        filePath: storageKey,
        fileSize: fileBuffer.length,
        mimeType: validation.normalizedMime,
        uploadedById: session.id,
      },
      include: {
        uploadedBy: { select: SAFE_USER_SELECT },
      },
    });

    await db.activityLog.create({
      data: {
        entityType: 'attachment',
        entityId: attachment.id,
        action: 'uploaded',
        actorId: session.id,
        meta: JSON.stringify({ fileName: attachment.fileName, fileSize: attachment.fileSize, backend, projectId: targetProjectId }),
      },
    }).catch(() => {});

    return NextResponse.json({ success: true, attachment, storageBackend: backend }, { headers: SECURITY_HEADERS });
  } catch (error) {
    console.error('File upload error:', error);
    return NextResponse.json({ error: 'Failed to upload attachment' }, { status: 500, headers: SECURITY_HEADERS });
  }
}
