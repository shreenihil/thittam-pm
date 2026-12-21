import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { appendAuthAudit } from '@/lib/registration/audit';
import { getAppBaseUrl, sendAuthEmail } from '@/lib/registration/mailer';
import { createOneTimeToken, isDisposableEmail, normalizeAndValidateEmail } from '@/lib/registration/security';
import { getRegistrationSettings } from '@/lib/registration/settings';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

const ALLOWED_INVITE_ROLES = new Set(['VIEWER', 'CLIENT', 'CONTRACTOR', 'INTERN', 'EMPLOYEE', 'TEAM_LEAD', 'HOD', 'HR']);

export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 60, windowMs: 60 * 1000, keyPrefix: 'admin_invites_get' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const invites = await db.inviteToken.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      email: true,
      role: true,
      departmentId: true,
      expiresAt: true,
      consumedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ invites }, { headers: SECURITY_HEADERS });
}

export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'admin_invites_post' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const settings = await getRegistrationSettings();
  const normalized = normalizeAndValidateEmail(body?.email, { allowPlusAlias: settings.allowPlusAlias });
  if (!normalized.valid) {
    return NextResponse.json({ error: normalized.error || 'Invalid email address' }, { status: 400, headers: SECURITY_HEADERS });
  }
  if (isDisposableEmail(normalized.domain, settings.disposableBlocklist)) {
    return NextResponse.json({ error: 'Disposable email domains are blocked.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const requestedRole = String(body?.role || 'VIEWER').toUpperCase();
  const role = ALLOWED_INVITE_ROLES.has(requestedRole) ? requestedRole : 'VIEWER';
  const departmentId = typeof body?.departmentId === 'string' && body.departmentId.trim() ? body.departmentId.trim() : null;

  const { rawToken, tokenHash, expiresAt } = createOneTimeToken();
  const invite = await db.inviteToken.create({
    data: {
      tokenHash,
      email: normalized.email,
      role,
      departmentId,
      createdById: session.id,
      expiresAt,
    },
    select: {
      id: true,
      email: true,
      role: true,
      departmentId: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  await appendAuthAudit({
    action: 'invite_created',
    actorEmail: session.email,
    targetEmail: normalized.email,
    ipAddress: getClientIp(req),
    meta: { role, inviteId: invite.id },
  });

  const inviteUrl = `${getAppBaseUrl(req)}/accept-invite?token=${encodeURIComponent(rawToken)}`;
  const mail = await sendAuthEmail({
    to: normalized.email,
    subject: 'You are invited to Thittam PM',
    text: `You have been invited to join Thittam PM.\n\nAccept your invite here (valid for 24 hours):\n${inviteUrl}`,
    actionUrl: inviteUrl,
  });

  return NextResponse.json(
    {
      success: true,
      invite,
      deliveryMode: mail.mode,
      // Returned once so self-hosters without SMTP can copy the link securely
      inviteUrl,
    },
    { status: 201, headers: SECURITY_HEADERS }
  );
}

export async function DELETE(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'admin_invites_del' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id')?.trim();
  if (!id) return NextResponse.json({ error: 'Invite id is required' }, { status: 400, headers: SECURITY_HEADERS });

  const updated = await db.inviteToken.updateMany({
    where: { id, revokedAt: null, consumedAt: null },
    data: { revokedAt: new Date() },
  });
  if (updated.count === 0) {
    return NextResponse.json({ error: 'Active invite not found' }, { status: 404, headers: SECURITY_HEADERS });
  }

  await appendAuthAudit({
    action: 'invite_revoked',
    actorEmail: session.email,
    ipAddress: getClientIp(req),
    meta: { inviteId: id },
  });

  return NextResponse.json({ success: true }, { headers: SECURITY_HEADERS });
}
