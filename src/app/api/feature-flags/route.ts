import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { getAllFeatureFlags } from '@/lib/featureFlags';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function GET(req: Request) {
  const rateLimit = applyRateLimit(req, { maxHits: 120, windowMs: 60 * 1000, keyPrefix: 'feature_flags' });
  if (!rateLimit.isAllowed) return rateLimit.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  return NextResponse.json({ flags: getAllFeatureFlags() }, { headers: SECURITY_HEADERS });
}
