import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS, safeJsonParse } from '@/lib/security';

/**
 * Admin Impersonation Audit Trail API.
 * Strictly ADMIN-only, non-ADMIN target only, reason required, and immutably logged in ActivityLog.
 */
export async function GET(req: Request) {
  const rateLimit = applyRateLimit(req, { maxHits: 60, windowMs: 60 * 1000, keyPrefix: 'impersonation_get' });
  if (!rateLimit.isAllowed) return rateLimit.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const events = await db.activityLog.findMany({
    where: {
      entityType: 'impersonation',
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  return NextResponse.json(
    {
      events: events.map((e) => ({
        ...e,
        meta: safeJsonParse(e.meta, null),
      })),
    },
    { headers: SECURITY_HEADERS }
  );
}

export async function POST(req: Request) {
  const rateLimit = applyRateLimit(req, { maxHits: 10, windowMs: 60 * 1000, keyPrefix: 'impersonation_post' });
  if (!rateLimit.isAllowed) return rateLimit.response!;

  if (!isFeatureEnabled('impersonation')) {
    return NextResponse.json({ error: 'Impersonation is disabled by policy' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const { action, targetUserId, reason } = await req.json().catch(() => ({}));
  if (action !== 'START' && action !== 'END') {
    return NextResponse.json({ error: 'action must be START or END' }, { status: 400, headers: SECURITY_HEADERS });
  }
  if (typeof targetUserId !== 'string' || !targetUserId.trim()) {
    return NextResponse.json({ error: 'targetUserId is required' }, { status: 400, headers: SECURITY_HEADERS });
  }
  if (action === 'START' && (typeof reason !== 'string' || reason.trim().length < 8)) {
    return NextResponse.json({ error: 'A clear support reason (min 8 characters) is required' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const target = await db.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (!target) {
    return NextResponse.json({ error: 'Target user not found' }, { status: 404, headers: SECURITY_HEADERS });
  }
  if (target.role === 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden: Cannot impersonate another ADMIN account' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const logEntry = await db.activityLog.create({
    data: {
      entityType: 'impersonation',
      entityId: target.id,
      action: action === 'START' ? 'impersonation_started' : 'impersonation_ended',
      actorId: session.id,
      meta: JSON.stringify({
        adminEmail: session.email,
        targetEmail: target.email,
        targetRole: target.role,
        reason: typeof reason === 'string' ? reason.trim().slice(0, 300) : null,
      }),
    },
  });

  return NextResponse.json({ success: true, auditLogId: logEntry.id }, { headers: SECURITY_HEADERS });
}
