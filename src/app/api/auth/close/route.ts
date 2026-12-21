import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth';
import { SECURITY_HEADERS } from '@/lib/security';
import { applyRateLimit } from '@/lib/rateLimit';

export async function POST(req: Request) {
  const rateLimit = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'auth_close' });
  if (!rateLimit.isAllowed) return rateLimit.response!;

  await clearSessionCookie();

  return NextResponse.json(
    { success: true },
    {
      headers: {
        ...SECURITY_HEADERS,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
