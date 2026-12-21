import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { buildAnonymizedUserPayload } from '@/lib/dataRetention';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function POST(req: Request) {
  try {
    const rateLimit = applyRateLimit(req, { maxHits: 10, windowMs: 60 * 1000, keyPrefix: 'gdpr_erasure' });
    if (!rateLimit.isAllowed) return rateLimit.response!;

    if (!isFeatureEnabled('gdpr_tools')) {
      return NextResponse.json({ error: 'GDPR tools are disabled by policy' }, { status: 403, headers: SECURITY_HEADERS });
    }

    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
    if (session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403, headers: SECURITY_HEADERS });
    }

    const { userId, confirm } = await req.json().catch(() => ({}));
    if (typeof userId !== 'string' || !userId.trim()) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400, headers: SECURITY_HEADERS });
    }
    if (confirm !== true) {
      return NextResponse.json({ error: 'Explicit confirm: true is required for GDPR erasure' }, { status: 400, headers: SECURITY_HEADERS });
    }
    if (userId === session.id) {
      return NextResponse.json({ error: 'Admins cannot erase their own active account' }, { status: 400, headers: SECURITY_HEADERS });
    }

    const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
    if (!target) {
      return NextResponse.json({ error: 'User not found' }, { status: 404, headers: SECURITY_HEADERS });
    }
    if (target.role === 'ADMIN') {
      return NextResponse.json({ error: 'Cannot erase another ADMIN account via GDPR endpoint' }, { status: 403, headers: SECURITY_HEADERS });
    }

    const anonymized = await buildAnonymizedUserPayload(userId);

    await db.$transaction([
      db.session.deleteMany({ where: { userId } }),
      db.notification.deleteMany({ where: { userId } }),
      db.approvalDelegation.updateMany({
        where: { OR: [{ delegatorId: userId }, { delegateId: userId }] },
        data: { isActive: false },
      }),
      db.user.update({ where: { id: userId }, data: anonymized }),
      db.activityLog.create({
        data: {
          entityType: 'user',
          entityId: userId,
          action: 'gdpr_user_erased',
          actorId: session.id,
          meta: JSON.stringify({ anonymizedEmail: anonymized.email }),
        },
      }),
    ]);

    return NextResponse.json({ success: true, erasedUserId: userId }, { headers: SECURITY_HEADERS });
  } catch (error) {
    console.error('GDPR erasure error:', error);
    return NextResponse.json({ error: 'Failed to process GDPR erasure request' }, { status: 500, headers: SECURITY_HEADERS });
  }
}
