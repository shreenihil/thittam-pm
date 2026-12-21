import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getRegistrationAdapter } from '@/lib/registration/adapters';
import { getAppBaseUrl } from '@/lib/registration/mailer';
import {
  compareTokenHashes,
  ensureMinResponseTime,
  hashToken,
  pickAllowlistedFields,
} from '@/lib/registration/security';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function GET(req: Request) {
  const startedAt = Date.now();
  const rl = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'invite_check' });
  if (!rl.isAllowed) return rl.response!;

  const { searchParams } = new URL(req.url);
  const rawToken = searchParams.get('token') || '';
  if (!rawToken || rawToken.length < 16) {
    await ensureMinResponseTime(startedAt, 150);
    return NextResponse.json({ valid: false, error: 'Invalid or expired invite token.' }, { status: 404, headers: SECURITY_HEADERS });
  }

  const tokenHash = hashToken(rawToken.trim());
  const invite = await db.inviteToken.findUnique({ where: { tokenHash } });
  const isValid =
    Boolean(invite) &&
    compareTokenHashes(invite!.tokenHash, tokenHash) &&
    !invite!.consumedAt &&
    !invite!.revokedAt &&
    invite!.expiresAt > new Date();

  await ensureMinResponseTime(startedAt, 150);
  if (!isValid) {
    return NextResponse.json({ valid: false, error: 'Invalid or expired invite token.' }, { status: 404, headers: SECURITY_HEADERS });
  }

  return NextResponse.json(
    {
      valid: true,
      email: invite!.email,
      expiresAt: invite!.expiresAt.toISOString(),
    },
    { status: 200, headers: SECURITY_HEADERS }
  );
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const rl = applyRateLimit(req, { maxHits: 15, windowMs: 60 * 1000, keyPrefix: 'invite_consume' });
  if (!rl.isAllowed) return rl.response!;

  const rawBody = await req.json().catch(() => ({}));
  const body = pickAllowlistedFields<{
    token: string;
    name: string;
    password: string;
    termsAccepted: boolean;
    privacyAccepted: boolean;
  }>(rawBody, ['token', 'name', 'password', 'termsAccepted', 'privacyAccepted']);

  const adapter = getRegistrationAdapter();
  const result = await adapter.consumeInvite({
    rawToken: String(body.token || ''),
    name: String(body.name || ''),
    password: String(body.password || ''),
    termsAccepted: Boolean(body.termsAccepted),
    privacyAccepted: Boolean(body.privacyAccepted),
    ipAddress: getClientIp(req),
    baseUrl: getAppBaseUrl(req),
  });

  await ensureMinResponseTime(startedAt, 200);
  return NextResponse.json(
    {
      success: result.ok,
      message: result.message,
      ...(result.ok ? {} : { error: result.message }),
    },
    { status: result.httpStatus, headers: SECURITY_HEADERS }
  );
}
