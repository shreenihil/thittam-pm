import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { SECURITY_HEADERS } from '@/lib/security';

export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const eventId = String(body.eventId || '');
  const action = body.action === 'ack' ? 'ack' : 'rsvp';

  const ev = await db.calendarEvent.findUnique({ where: { id: eventId } });
  if (!ev) return NextResponse.json({ error: 'Event not found.' }, { status: 404, headers: SECURITY_HEADERS });

  if (action === 'ack') {
    await db.calendarAnnouncementAck.upsert({
      where: { eventId_userId: { eventId, userId: session.id } },
      create: { eventId, userId: session.id },
      update: { ackedAt: new Date() },
    });
    return NextResponse.json({ ok: true, acked: true }, { headers: SECURITY_HEADERS });
  }

  const status = ['ACCEPTED', 'DECLINED', 'TENTATIVE'].includes(body.status) ? body.status : 'ACCEPTED';
  if (ev.mandatory && status === 'DECLINED' && !String(body.reason || '').trim()) {
    return NextResponse.json(
      { error: 'This event is marked mandatory and cannot be declined silently. Provide a reason.' },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  await db.calendarAttendee.upsert({
    where: { eventId_email: { eventId, email: session.email } },
    create: { eventId, userId: session.id, email: session.email, name: session.name, rsvpStatus: status },
    update: { userId: session.id, rsvpStatus: status },
  });

  return NextResponse.json({ ok: true, rsvpStatus: status }, { headers: SECURITY_HEADERS });
}
