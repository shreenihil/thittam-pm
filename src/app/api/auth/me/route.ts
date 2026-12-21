import { applyRateLimit } from "@/lib/rateLimit";
import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { SECURITY_HEADERS } from '@/lib/security';

export async function GET(req: Request) {
  const _rl = applyRateLimit(req, { maxHits: 120, windowMs: 60 * 1000, keyPrefix: "auth_me_get" });
  if (!_rl.isAllowed) return _rl.response!;
  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json(
      { user: null },
      {
        status: 401,
        headers: {
          ...SECURITY_HEADERS,
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          'Pragma': 'no-cache',
        },
      }
    );
  }
  return NextResponse.json(
    { user: session },
    {
      headers: {
        ...SECURITY_HEADERS,
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'Pragma': 'no-cache',
      },
    }
  );
}
