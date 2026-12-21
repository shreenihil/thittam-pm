import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { cookies } from 'next/headers';
import { COOKIE_NAME, INACTIVITY_TIMEOUT_MS } from '@/lib/auth';
import { SECURITY_HEADERS } from '@/lib/security';
import { applyRateLimit } from '@/lib/rateLimit';

export async function POST(req: Request) {
  const rateLimit = applyRateLimit(req, { maxHits: 120, windowMs: 60 * 1000, keyPrefix: 'auth_heartbeat' });
  if (!rateLimit.isAllowed) return rateLimit.response!;

  const cookieStore = cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  }

  const dbSession = await db.session.findUnique({
    where: { sessionToken: token },
  });

  if (!dbSession) {
    return NextResponse.json({ error: 'Session expired' }, { status: 401, headers: SECURITY_HEADERS });
  }

  const now = new Date();
  if (now > dbSession.expiresAt) {
    await db.session.delete({ where: { id: dbSession.id } }).catch(() => {});
    cookieStore.delete(COOKIE_NAME);
    return NextResponse.json({ error: 'Session expired' }, { status: 401, headers: SECURITY_HEADERS });
  }

  const inactivityMs = now.getTime() - dbSession.lastActiveAt.getTime();
  if (inactivityMs > INACTIVITY_TIMEOUT_MS) {
    await db.session.delete({ where: { id: dbSession.id } }).catch(() => {});
    cookieStore.delete(COOKIE_NAME);
    return NextResponse.json({ error: 'Session timed out due to inactivity' }, { status: 401, headers: SECURITY_HEADERS });
  }

  await db.session.update({
    where: { id: dbSession.id },
    data: { lastActiveAt: now },
  });

  return NextResponse.json(
    { success: true, lastActiveAt: now.toISOString() },
    {
      headers: {
        ...SECURITY_HEADERS,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
