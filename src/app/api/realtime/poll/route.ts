import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { generateWeakEtag } from '@/lib/concurrency';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export const dynamic = 'force-dynamic';

/**
 * Cursor-based delta long-poll endpoint (max 25s hold, jittered backoff suggested by client).
 * Designed for Managed Node.js hosts (Hostinger/GoDaddy/cPanel) without inbound WebSockets.
 */
export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 120, windowMs: 60 * 1000, keyPrefix: 'rt_poll' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const url = new URL(req.url);
  const sinceRaw = url.searchParams.get('since');
  const sinceDate = sinceRaw ? new Date(sinceRaw) : new Date(Date.now() - 60_000);
  const waitMs = Math.min(25_000, Math.max(0, Number.parseInt(url.searchParams.get('waitMs') || '0', 10) || 0));

  const queryDeltas = async () => {
    const [notifications, events] = await Promise.all([
      db.notification.findMany({
        where: { userId: session.id, createdAt: { gt: sinceDate } },
        orderBy: { createdAt: 'asc' },
        take: 30,
        select: { id: true, type: true, message: true, link: true, isRead: true, createdAt: true },
      }),
      db.calendarEvent.findMany({
        where: {
          updatedAt: { gt: sinceDate },
          OR: [{ visibility: 'ORG' }, { createdById: session.id }],
        },
        orderBy: { updatedAt: 'asc' },
        take: 20,
        select: { id: true, title: true, updatedAt: true, cancelled: true },
      }),
    ]);
    return { notifications, events };
  };

  let deltas = await queryDeltas();
  if (waitMs > 0 && deltas.notifications.length === 0 && deltas.events.length === 0) {
    // Wait up to waitMs in short slices so the response returns promptly when data arrives
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline && !req.signal.aborted) {
      await new Promise((r) => setTimeout(r, 1500));
      deltas = await queryDeltas();
      if (deltas.notifications.length > 0 || deltas.events.length > 0) break;
    }
  }

  const cursor = new Date().toISOString();
  const payload = JSON.stringify({
    cursor,
    nextPollAfterMs: 3000 + Math.floor(Math.random() * 2000), // jitter prevents thundering herd
    ...deltas,
  });
  const etag = generateWeakEtag(payload);
  if (req.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304, headers: { ...SECURITY_HEADERS, ETag: etag } });
  }

  return new NextResponse(payload, {
    status: 200,
    headers: {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json',
      ETag: etag,
      'Cache-Control': 'no-store',
    },
  });
}
