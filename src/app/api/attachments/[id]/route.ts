import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkProjectAccess } from '@/lib/permissions';
import { applyRateLimit } from '@/lib/rateLimit';
import { deleteStoredFile, isInlineSafeMime, readStoredFile } from '@/lib/storage';
import { SECURITY_HEADERS, sanitizeDownloadFilename } from '@/lib/security';

export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const rateLimit = applyRateLimit(req, { maxHits: 120, windowMs: 60 * 1000, keyPrefix: 'attachments_get' });
    if (!rateLimit.isAllowed) return rateLimit.response!;

    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

    const { id } = params;
    const attachment = await db.attachment.findUnique({ where: { id } });
    if (!attachment) return NextResponse.json({ error: 'Attachment not found' }, { status: 404, headers: SECURITY_HEADERS });

    if (attachment.projectId) {
      const access = await checkProjectAccess(session, attachment.projectId);
      if (!access.hasAccess) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });
    } else if (session.role !== 'ADMIN' && attachment.uploadedById !== session.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });
    }

    const fileBuffer = await readStoredFile(attachment.filePath);
    if (!fileBuffer) {
      return NextResponse.json({ error: 'File not found in storage' }, { status: 404, headers: SECURITY_HEADERS });
    }

    const safeName = sanitizeDownloadFilename(attachment.fileName);
    const disposition = isInlineSafeMime(attachment.mimeType) ? 'inline' : 'attachment';

    return new NextResponse(new Uint8Array(fileBuffer), {
      headers: {
        ...SECURITY_HEADERS,
        'Content-Type': attachment.mimeType || 'application/octet-stream',
        'Content-Disposition': `${disposition}; filename="${safeName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (error) {
    console.error('Attachment download error:', error);
    return NextResponse.json({ error: 'Failed to download attachment' }, { status: 500, headers: SECURITY_HEADERS });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const rateLimit = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'attachments_delete' });
    if (!rateLimit.isAllowed) return rateLimit.response!;

    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
    if (session.role === 'VIEWER') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

    const { id } = params;
    const attachment = await db.attachment.findUnique({ where: { id } });
    if (!attachment) return NextResponse.json({ error: 'Attachment not found' }, { status: 404, headers: SECURITY_HEADERS });

    const isOwner = attachment.uploadedById === session.id;
    let isAuthorized = session.role === 'ADMIN' || isOwner;

    if (!isAuthorized && attachment.projectId && session.role === 'HOD') {
      const project = await db.project.findUnique({ where: { id: attachment.projectId }, select: { departmentId: true } });
      if (project && project.departmentId === session.departmentId) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });
    }

    await deleteStoredFile(attachment.filePath);
    await db.attachment.delete({ where: { id } });

    await db.activityLog.create({
      data: {
        entityType: 'attachment',
        entityId: id,
        action: 'deleted',
        actorId: session.id,
        meta: JSON.stringify({ fileName: attachment.fileName, projectId: attachment.projectId }),
      },
    }).catch(() => {});

    return NextResponse.json({ success: true }, { headers: SECURITY_HEADERS });
  } catch (error) {
    console.error('Attachment delete error:', error);
    return NextResponse.json({ error: 'Failed to delete attachment' }, { status: 500, headers: SECURITY_HEADERS });
  }
}
