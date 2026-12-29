import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { buildIcsCalendar } from '@/lib/calendar/ics';
import { findBusyConflicts } from '@/lib/calendar/rrule';
import { sendAuthEmail } from '@/lib/registration/mailer';
import { appendAuthAudit } from '@/lib/registration/audit';
import { recordOptimisticConflict } from '@/lib/concurrency';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 40, windowMs: 60 * 1000, keyPrefix: 'cal_ev_post' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role === 'VIEWER') {
    return NextResponse.json({ error: 'Viewers cannot create calendar events.' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const body = await req.json().catch(() => ({}));
  const title = String(body.title || '').trim().slice(0, 160);
  if (!title) return NextResponse.json({ error: 'Event title is required.' }, { status: 400, headers: SECURITY_HEADERS });

  const startAt = new Date(body.startAt);
  const endAt = new Date(body.endAt);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()) || endAt <= startAt) {
    return NextResponse.json({ error: 'Valid start and end times are required (end must be after start).' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const visibility = ['ORG', 'DEPARTMENT', 'PROJECT', 'PRIVATE', 'BUSY_ONLY'].includes(body.visibility)
    ? body.visibility
    : 'PROJECT';
  const isLeader = ['ADMIN', 'HOD', 'TEAM_LEAD'].includes(session.role);
  if (visibility === 'ORG' && !isLeader) {
    return NextResponse.json({ error: 'Only leadership roles can publish org-wide events.' }, { status: 403, headers: SECURITY_HEADERS });
  }

  // Conflict warning check (non-blocking warning returned in response)
  const existingOverlaps = await db.calendarEvent.findMany({
    where: {
      cancelled: false,
      createdById: session.id,
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
    select: { id: true, title: true, startAt: true, endAt: true },
    take: 5,
  });
  const conflicts = findBusyConflicts({ startAt, endAt }, existingOverlaps);

  const attendeeEmails: string[] = Array.isArray(body.attendees)
    ? Array.from(new Set(body.attendees.map((e: unknown) => String(e || '').trim().toLowerCase()).filter((e: string) => e.includes('@'))))
    : [];
  const minutesBefore = Number.isFinite(Number(body.reminderMinutes)) ? Math.max(0, Number(body.reminderMinutes)) : 15;
  const icsUid = `${crypto.randomUUID()}@thittam.local`;

  const created = await db.calendarEvent.create({
    data: {
      title,
      description: typeof body.description === 'string' ? body.description.slice(0, 2000) : null,
      eventType: ['MEETING', 'ORG_EVENT', 'LEAVE', 'HOLIDAY', 'ANNOUNCEMENT', 'DEADLINE'].includes(body.eventType) ? body.eventType : 'MEETING',
      visibility,
      mandatory: Boolean(body.mandatory) && isLeader,
      departmentId: body.departmentId || session.departmentId || null,
      projectId: body.projectId || null,
      createdById: session.id,
      startAt,
      endAt,
      allDay: Boolean(body.allDay),
      timezone: typeof body.timezone === 'string' && body.timezone.trim() ? body.timezone.trim() : 'UTC',
      rrule: typeof body.rrule === 'string' && body.rrule.trim() ? body.rrule.trim().toUpperCase() : null,
      meetingLink: typeof body.meetingLink === 'string' && body.meetingLink.trim() ? body.meetingLink.trim().slice(0, 300) : null,
      location: typeof body.location === 'string' ? body.location.trim().slice(0, 150) : null,
      icsUid,
      attendees: {
        create: attendeeEmails.map((email) => ({ email, rsvpStatus: 'PENDING' })),
      },
      reminders: {
        create: {
          userId: session.id,
          minutesBefore,
          channel: 'IN_APP',
          idempotencyKey: `rem_${icsUid}_${session.id}_${minutesBefore}`,
        },
      },
    },
    include: { attendees: true },
  });

  if (attendeeEmails.length > 0) {
    const icsInvite = buildIcsCalendar(
      [{ uid: icsUid, title: created.title, description: created.description, meetingLink: created.meetingLink, startAt, endAt, allDay: created.allDay, rrule: created.rrule, sequence: 0, organizerEmail: session.email }],
      { method: 'REQUEST', calendarName: 'Thittam Invite' }
    );
    for (const email of attendeeEmails.slice(0, 15)) {
      await sendAuthEmail({
        to: email,
        subject: `Invite: ${created.title}`,
        text: `You are invited to "${created.title}" (${startAt.toISOString()}).\n\n${icsInvite}`,
      }).catch(() => {});
    }
  }

  await appendAuthAudit({
    action: 'calendar_event_created',
    actorEmail: session.email,
    ipAddress: getClientIp(req),
    meta: { eventId: created.id, visibility: created.visibility, mandatory: created.mandatory },
  }).catch(() => {});

  return NextResponse.json({ event: created, conflicts }, { status: 201, headers: SECURITY_HEADERS });
}

export async function PATCH(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const id = String(body.id || '');
  const expectedVersion = Number(body.version);
  if (!id) return NextResponse.json({ error: 'Event id is required.' }, { status: 400, headers: SECURITY_HEADERS });

  const existing = await db.calendarEvent.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: 'Event not found.' }, { status: 404, headers: SECURITY_HEADERS });
  if (existing.createdById !== session.id && session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });
  }

  if (Number.isFinite(expectedVersion) && existing.version !== expectedVersion) {
    recordOptimisticConflict();
    return NextResponse.json(
      { error: 'Someone else edited this event. Reload to merge changes.', serverVersion: existing.version },
      { status: 409, headers: SECURITY_HEADERS }
    );
  }

  const updated = await db.calendarEvent.update({
    where: { id },
    data: {
      ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title.trim().slice(0, 160) } : {}),
      ...(body.startAt ? { startAt: new Date(body.startAt) } : {}),
      ...(body.endAt ? { endAt: new Date(body.endAt) } : {}),
      ...(typeof body.cancelled === 'boolean' ? { cancelled: body.cancelled } : {}),
      sequence: { increment: 1 },
      version: { increment: 1 },
    },
  });

  return NextResponse.json({ event: updated }, { headers: SECURITY_HEADERS });
}
