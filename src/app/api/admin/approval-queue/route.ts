import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { appendAuthAudit } from '@/lib/registration/audit';
import { sendAuthEmail } from '@/lib/registration/mailer';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 60, windowMs: 60 * 1000, keyPrefix: 'admin_approval_get' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const pendingUsers = await db.user.findMany({
    where: { approvalStatus: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      emailVerified: true,
      registrationMethod: true,
      termsAcceptedAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ pendingUsers }, { headers: SECURITY_HEADERS });
}

export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'admin_approval_post' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  const decision = body?.decision === 'APPROVE' ? 'APPROVED' : body?.decision === 'REJECT' ? 'REJECTED' : null;

  if (!userId || !decision) {
    return NextResponse.json({ error: 'userId and decision (APPROVE | REJECT) are required.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const target = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, approvalStatus: true },
  });
  if (!target) return NextResponse.json({ error: 'User not found.' }, { status: 404, headers: SECURITY_HEADERS });

  await db.user.update({
    where: { id: userId },
    data: {
      approvalStatus: decision,
      isActive: decision === 'APPROVED',
    },
  });

  await appendAuthAudit({
    action: decision === 'APPROVED' ? 'user_approved' : 'user_rejected',
    actorEmail: session.email,
    targetEmail: target.email,
    ipAddress: getClientIp(req),
  });

  await sendAuthEmail({
    to: target.email,
    subject: decision === 'APPROVED' ? 'Your Thittam PM account is approved' : 'Your Thittam PM registration update',
    text: decision === 'APPROVED'
      ? 'Your account has been approved by an administrator. You can now sign in.'
      : 'Your registration request was not approved at this time.',
  });

  return NextResponse.json({ success: true, status: decision }, { headers: SECURITY_HEADERS });
}
