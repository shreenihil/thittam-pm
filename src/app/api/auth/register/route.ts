import { NextResponse } from 'next/server';
import { getRegistrationAdapter } from '@/lib/registration/adapters';
import { getAppBaseUrl } from '@/lib/registration/mailer';
import {
  ensureMinResponseTime,
  pickAllowlistedFields,
  verifyCaptchaToken,
} from '@/lib/registration/security';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function POST(req: Request) {
  const startedAt = Date.now();
  const ip = getClientIp(req);

  const ipRl = applyRateLimit(req, { maxHits: 15, windowMs: 60 * 1000, keyPrefix: 'auth_register_ip' });
  if (!ipRl.isAllowed) return ipRl.response!;

  const rawBody = await req.json().catch(() => ({}));
  // Mass-assignment protection: strictly ignore role, workspace, isAdmin, departmentId, etc.
  const body = pickAllowlistedFields<{
    name: string;
    email: string;
    password: string;
    inviteToken: string;
    captchaToken: string;
    termsAccepted: boolean;
    privacyAccepted: boolean;
  }>(rawBody, ['name', 'email', 'password', 'inviteToken', 'captchaToken', 'termsAccepted', 'privacyAccepted']);

  if (typeof body.email === 'string' && body.email.trim()) {
    const emailRl = applyRateLimit(req, {
      maxHits: 8,
      windowMs: 60 * 1000,
      keyPrefix: 'auth_register_email',
      customIdentifier: body.email.trim().toLowerCase(),
    });
    if (!emailRl.isAllowed) return emailRl.response!;
  }

  const captchaOk = await verifyCaptchaToken(body.captchaToken, ip);
  if (!captchaOk) {
    await ensureMinResponseTime(startedAt, 200);
    return NextResponse.json({ error: 'CAPTCHA verification failed. Please retry.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const adapter = getRegistrationAdapter();
  const result = await adapter.register({
    name: String(body.name || ''),
    email: String(body.email || ''),
    password: String(body.password || ''),
    inviteToken: typeof body.inviteToken === 'string' ? body.inviteToken : undefined,
    termsAccepted: Boolean(body.termsAccepted),
    privacyAccepted: Boolean(body.privacyAccepted),
    ipAddress: ip,
    baseUrl: getAppBaseUrl(req),
  });

  await ensureMinResponseTime(startedAt, 220);

  return NextResponse.json(
    {
      accepted: result.accepted,
      status: result.status,
      message: result.message,
      ...(result.accepted ? {} : { error: result.message }),
    },
    { status: result.httpStatus, headers: SECURITY_HEADERS }
  );
}
