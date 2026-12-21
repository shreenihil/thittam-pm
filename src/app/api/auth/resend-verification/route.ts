import { NextResponse } from 'next/server';
import { getRegistrationAdapter } from '@/lib/registration/adapters';
import { getAppBaseUrl } from '@/lib/registration/mailer';
import { ensureMinResponseTime } from '@/lib/registration/security';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function POST(req: Request) {
  const startedAt = Date.now();
  const ipRl = applyRateLimit(req, { maxHits: 10, windowMs: 60 * 1000, keyPrefix: 'auth_resend_ip' });
  if (!ipRl.isAllowed) return ipRl.response!;

  const body = await req.json().catch(() => ({}));
  const email = typeof body?.email === 'string' ? body.email : '';

  if (email.trim()) {
    const emailRl = applyRateLimit(req, {
      maxHits: 3,
      windowMs: 60 * 1000,
      keyPrefix: 'auth_resend_email',
      customIdentifier: email.trim().toLowerCase(),
    });
    if (!emailRl.isAllowed) return emailRl.response!;
  }

  const adapter = getRegistrationAdapter();
  const result = await adapter.resendVerification(email, getClientIp(req), getAppBaseUrl(req));
  await ensureMinResponseTime(startedAt, 220);

  return NextResponse.json(
    { accepted: result.accepted, message: result.message },
    { status: 200, headers: SECURITY_HEADERS }
  );
}
