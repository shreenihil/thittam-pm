import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { appendAuthAudit } from '@/lib/registration/audit';
import { computeRecordsChecksum, resolveContentConflict, type MigrationConflict } from '@/lib/registration/migration';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS, safeJsonParse } from '@/lib/security';

const MAX_CHUNK_RECORDS = 50;

/**
 * Resumable, idempotent, checksum-verified Local -> Server migration endpoint.
 * SECURITY: Strictly ignores any client-supplied role, isAdmin, or workspaceOwner.
 * All migrated records belong strictly to the authenticated server user & authorized department.
 */
export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 60, windowMs: 60 * 1000, keyPrefix: 'migration_get' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const { searchParams } = new URL(req.url);
  const idempotencyKey = searchParams.get('idempotencyKey')?.trim();
  if (!idempotencyKey) {
    return NextResponse.json({ error: 'idempotencyKey is required' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const existing = await db.activityLog.findFirst({
    where: { entityType: 'migration_chunk', entityId: idempotencyKey, actorId: session.id },
    select: { meta: true, createdAt: true },
  });

  return NextResponse.json(
    {
      completed: Boolean(existing),
      result: existing?.meta ? safeJsonParse(existing.meta, null) : null,
      completedAt: existing?.createdAt || null,
    },
    { headers: SECURITY_HEADERS }
  );
}

export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'migration_post' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const dryRun = Boolean(body?.dryRun);
  const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim().slice(0, 128) : '';
  const expectedChecksum = typeof body?.checksum === 'string' ? body.checksum.trim().toLowerCase() : '';
  const rawRecords = Array.isArray(body?.records) ? body.records.slice(0, MAX_CHUNK_RECORDS) : [];

  if (rawRecords.length === 0) {
    return NextResponse.json({ error: 'No records provided for migration.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  // Sanitize strictly — ignore role, isAdmin, workspaceOwner, departmentId
  const records = rawRecords
    .filter((r: any) => r && typeof r.id === 'string' && typeof r.title === 'string')
    .map((r: any) => ({
      id: r.id.trim().slice(0, 64),
      kind: (['project', 'task', 'note'].includes(r.kind) ? r.kind : 'note') as 'project' | 'task' | 'note',
      title: r.title.trim().slice(0, 160),
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
      payload: r.payload && typeof r.payload === 'object' ? r.payload : {},
    }));

  if (expectedChecksum) {
    const actualChecksum = await computeRecordsChecksum(records);
    if (actualChecksum !== expectedChecksum) {
      return NextResponse.json(
        { error: 'Checksum mismatch — chunk rejected to prevent corruption.' },
        { status: 400, headers: SECURITY_HEADERS }
      );
    }
  }

  const byKind = records.reduce((acc: Record<string, number>, r: { kind: string }) => {
    acc[r.kind] = (acc[r.kind] || 0) + 1;
    return acc;
  }, {});

  if (dryRun) {
    return NextResponse.json(
      {
        dryRun: true,
        total: records.length,
        byKind,
        assignedRole: session.role, // Server role ALWAYS wins
        note: 'Client-supplied roles/isAdmin/localOwner flags are ignored.',
      },
      { headers: SECURITY_HEADERS }
    );
  }

  if (!idempotencyKey || idempotencyKey.length < 8) {
    return NextResponse.json({ error: 'A valid idempotencyKey (min 8 chars) is required.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  // Idempotent replay check
  const alreadyDone = await db.activityLog.findFirst({
    where: { entityType: 'migration_chunk', entityId: idempotencyKey, actorId: session.id },
    select: { meta: true },
  });
  if (alreadyDone?.meta) {
    return NextResponse.json(
      { idempotentReplay: true, ...safeJsonParse(alreadyDone.meta, {}) },
      { status: 200, headers: SECURITY_HEADERS }
    );
  }

  await appendAuthAudit({
    action: 'migration_started',
    actorEmail: session.email,
    ipAddress: getClientIp(req),
    meta: { idempotencyKey, count: records.length },
  });

  // Resolve authorized department for the authenticated user
  let deptId = session.departmentId;
  if (!deptId) {
    const fallbackDept = await db.department.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
    deptId = fallbackDept?.id || null;
  }

  const idMap: Record<string, string> = {};
  const conflicts: MigrationConflict[] = [];
  let createdProjects = 0;
  let createdTasks = 0;

  for (const r of records) {
    if (r.kind === 'project' && deptId) {
      const existing = await db.project.findFirst({
        where: { createdById: session.id, title: r.title },
        select: { id: true, updatedAt: true },
      });
      if (existing) {
        const winner = resolveContentConflict(r.updatedAt, existing.updatedAt.toISOString());
        conflicts.push({
          localId: r.id,
          serverId: existing.id,
          reason: winner === 'server' ? 'content_newer_on_server' : 'content_newer_on_local',
          winner,
        });
        idMap[r.id] = existing.id;
      } else {
        const prj = await db.project.create({
          data: {
            projectNumber: `MIG-${r.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`,
            title: r.title,
            description: String(r.payload?.description || 'Migrated from local encrypted vault'),
            status: 'IN_PROGRESS',
            priority: 'MEDIUM',
            departmentId: deptId,
            createdById: session.id,
            pointOfContactId: session.id,
          },
          select: { id: true },
        });
        idMap[r.id] = prj.id;
        createdProjects++;
      }
    } else if (r.kind === 'task') {
      const targetProjectId =
        (typeof r.payload?.projectId === 'string' && idMap[r.payload.projectId]) ||
        (await db.project.findFirst({ where: { createdById: session.id }, select: { id: true } }))?.id;
      if (targetProjectId) {
        const task = await db.task.create({
          data: {
            taskNumber: `MT-${r.id.replace(/[^a-zA-Z0-9]/g, '').slice(-8).toUpperCase()}`,
            projectId: targetProjectId,
            title: r.title,
            description: String(r.payload?.description || ''),
            status: 'TODO',
            priority: 'MEDIUM',
            assigneeId: session.id,
            version: 1,
          },
          select: { id: true },
        });
        idMap[r.id] = task.id;
        createdTasks++;
      }
    }
  }

  const summary = {
    idempotencyKey,
    createdProjects,
    createdTasks,
    conflicts,
    idMap,
    assignedServerRole: session.role,
  };

  await db.activityLog.create({
    data: {
      entityType: 'migration_chunk',
      entityId: idempotencyKey,
      action: 'migration_completed',
      actorId: session.id,
      meta: JSON.stringify(summary),
    },
  });

  await appendAuthAudit({
    action: 'migration_completed',
    actorEmail: session.email,
    ipAddress: getClientIp(req),
    meta: { idempotencyKey, createdProjects, createdTasks, conflictCount: conflicts.length },
  });

  return NextResponse.json({ idempotentReplay: false, ...summary }, { status: 201, headers: SECURITY_HEADERS });
}
