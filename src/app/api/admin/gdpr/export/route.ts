import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { exportUserPersonalData } from '@/lib/dataRetention';
import { isFeatureEnabled } from '@/lib/featureFlags';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function GET(req: Request) {
  const rateLimit = applyRateLimit(req, { maxHits: 10, windowMs: 60 * 1000, keyPrefix: 'gdpr_export' });
  if (!rateLimit.isAllowed) return rateLimit.response!;

  if (!isFeatureEnabled('gdpr_tools')) {
    return NextResponse.json({ error: 'GDPR tools are disabled by policy' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const { searchParams } = new URL(req.url);
  const targetUserId = searchParams.get('userId')?.trim() || session.id;

  // Users may export their own data; only ADMIN can export another user's data
  if (targetUserId !== session.id && session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const data = await exportUserPersonalData(targetUserId);
  if (!data) {
    return NextResponse.json({ error: 'User not found' }, { status: 404, headers: SECURITY_HEADERS });
  }

  await db.activityLog.create({
    data: {
      entityType: 'user',
      entityId: targetUserId,
      action: 'gdpr_data_exported',
      actorId: session.id,
      meta: JSON.stringify({ selfService: targetUserId === session.id }),
    },
  }).catch(() => {});

  return new NextResponse(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="thittam-gdpr-export-${targetUserId}.json"`,
    },
  });
}
