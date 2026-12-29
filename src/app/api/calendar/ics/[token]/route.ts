import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { buildIcsCalendar, hashFeedToken } from '@/lib/calendar/ics';
import { SECURITY_HEADERS } from '@/lib/security';

export const dynamic = 'force-dynamic';

/**
 * Revocable secret-token ICS subscription feed.
 * Never leaks PRIVATE events of other users.
 */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const tokenHash = hashFeedToken(params.token || '');
  const feed = await db.calendarFeedToken.findUnique({ where: { tokenHash } });
  if (!feed || feed.revokedAt) {
    return NextResponse.json({ error: 'Calendar feed token is invalid or revoked.' }, { status: 404, headers: SECURITY_HEADERS });
  }

  const events = await db.calendarEvent.findMany({
    where: {
      cancelled: false,
      OR:
        feed.scope === 'ORG'
          ? [{ visibility: 'ORG' }]
          : [
              { visibility: 'ORG' },
              { createdById: feed.userId },
              { attendees: { some: { userId: feed.userId } } },
            ],
    },
    take: 200,
    orderBy: { startAt: 'asc' },
  });

  const ics = buildIcsCalendar(
    events.map((e) => ({
      uid: e.icsUid,
      title: e.visibility === 'BUSY_ONLY' && e.createdById !== feed.userId ? 'Busy' : e.title,
      description: e.visibility === 'BUSY_ONLY' && e.createdById !== feed.userId ? null : e.description,
      location: e.location,
      meetingLink: e.visibility === 'BUSY_ONLY' && e.createdById !== feed.userId ? null : e.meetingLink,
      startAt: e.startAt,
      endAt: e.endAt,
      allDay: e.allDay,
      rrule: e.rrule,
      sequence: e.sequence,
      cancelled: e.cancelled,
    })),
    { calendarName: feed.label }
  );

  return new NextResponse(ics, {
    headers: {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
