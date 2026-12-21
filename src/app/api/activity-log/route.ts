import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { canViewActivityLog } from '@/lib/permissions';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS, safeJsonParse } from '@/lib/security';

export async function GET(req: Request) {
  const rateLimit = applyRateLimit(req, { maxHits: 60, windowMs: 60 * 1000, keyPrefix: 'activity_log' });
  if (!rateLimit.isAllowed) return rateLimit.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  if (!canViewActivityLog(session)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(200, Math.max(1, Number.parseInt(searchParams.get('limit') || '50', 10) || 50));
  const entityType = searchParams.get('entityType')?.trim() || undefined;
  const action = searchParams.get('action')?.trim() || undefined;

  const whereClause: any = {};
  if (entityType) whereClause.entityType = entityType;
  if (action) whereClause.action = action;

  // Scope HODs strictly to their department's actors
  if (session.role === 'HOD') {
    const deptUsers = await db.user.findMany({
      where: { departmentId: session.departmentId || '__none__' },
      select: { id: true },
    });
    whereClause.actorId = { in: deptUsers.map((u) => u.id) };
  }

  const [logs, total] = await Promise.all([
    db.activityLog.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.activityLog.count({ where: whereClause }),
  ]);

  const actorIds = [...new Set(logs.map((l) => l.actorId))];
  const actors = await db.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, name: true, email: true, designation: true, role: true },
  });
  const actorMap = new Map(actors.map((a) => [a.id, a]));

  const enrichedLogs = logs.map((log) => ({
    ...log,
    actor: actorMap.get(log.actorId) || null,
    meta: safeJsonParse(log.meta, null),
  }));

  return NextResponse.json(
    { logs: enrichedLogs, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    { headers: SECURITY_HEADERS }
  );
}
