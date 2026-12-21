import { NextResponse } from 'next/server';
import { getRegistrationAdapter } from '@/lib/registration/adapters';
import { ensureMinResponseTime } from '@/lib/registration/security';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function POST(req: Request) {
  const startedAt = Date.now();
  const rl = applyRateLimit(req, { maxHits: 20, windowMs: 60 * 1000, keyPrefix: 'auth_verify_email' });
  if (!rl.isAllowed) return rl.response!;

  const body = await req.json().catch(() => ({}));
  const rawToken = typeof body?.token === 'string' ? body.token : '';

  const adapter = getRegistrationAdapter();
  const result = await adapter.verifyEmail(rawToken, getClientIp(req));
  await ensureMinResponseTime(startedAt, 150);

  return NextResponse.json(
    {
      success: result.ok,
      message: result.message,
      approvalStatus: result.approvalStatus,
      ...(result.ok ? {} : { error: result.message }),
    },
    { status: result.httpStatus, headers: SECURITY_HEADERS }
  );
}
