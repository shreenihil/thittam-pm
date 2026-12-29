import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { expandCalendarEvent } from '@/lib/calendar/rrule';
import { generateWeakEtag } from '@/lib/concurrency';
import { applyRateLimit } from '@/lib/rateLimit';
import { safeJsonParse, SECURITY_HEADERS } from '@/lib/security';

export const dynamic = 'force-dynamic';

/**
 * Unified permission-aware calendar range query (capped to 120 days).
 * Combines CalendarEvents, Task due dates, and Project Milestones.
 */
export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 120, windowMs: 60 * 1000, keyPrefix: 'cal_get' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const url = new URL(req.url);
  const startRaw = url.searchParams.get('start');
  const endRaw = url.searchParams.get('end');
  const start = startRaw ? new Date(startRaw) : new Date(Date.now() - 7 * 86_400_000);
  const end = endRaw ? new Date(endRaw) : new Date(Date.now() + 45 * 86_400_000);

  // Cap query range to protect DB on large tenants
  const maxEnd = new Date(start.getTime() + 120 * 86_400_000);
  const cappedEnd = end > maxEnd ? maxEnd : end;

  const isAdmin = session.role === 'ADMIN';

  const [events, tasks, milestones] = await Promise.all([
    db.calendarEvent.findMany({
      where: {
        cancelled: false,
        OR: [
          { startAt: { lte: cappedEnd }, endAt: { gte: start } },
          { rrule: { not: null }, startAt: { lte: cappedEnd } },
        ],
      },
      include: {
        attendees: { select: { id: true, userId: true, email: true, name: true, rsvpStatus: true } },
        acks: { where: { userId: session.id }, select: { ackedAt: true } },
      },
      orderBy: { startAt: 'asc' },
      take: 300,
    }),
    db.task.findMany({
      where: {
        dueDate: { gte: start, lte: cappedEnd },
        ...(isAdmin ? {} : { OR: [{ assigneeId: session.id }, { project: { members: { some: { userId: session.id } } } }] }),
      },
      select: { id: true, taskNumber: true, title: true, status: true, priority: true, dueDate: true, startDate: true, projectId: true, assignee: { select: { id: true, name: true } } },
      take: 200,
    }),
    db.milestone.findMany({
      where: {
        dueDate: { gte: start, lte: cappedEnd },
        ...(isAdmin ? {} : { project: { members: { some: { userId: session.id } } } }),
      },
      select: { id: true, title: true, dueDate: true, isCompleted: true, projectId: true },
      take: 100,
    }),
  ]);

  const items: Array<Record<string, unknown>> = [];

  for (const ev of events) {
    // Enforce visibility RBAC strictly
    const isOwner = ev.createdById === session.id;
    const isAttendee = ev.attendees.some((a) => a.userId === session.id || a.email === session.email);
    if (ev.visibility === 'PRIVATE' && !isOwner && !isAttendee && !isAdmin) continue;
    if (ev.visibility === 'DEPARTMENT' && !isAdmin && !isOwner && ev.departmentId !== session.departmentId) continue;

    const busyOnlyMasked = ev.visibility === 'BUSY_ONLY' && !isOwner && !isAttendee && !isAdmin;
    const exdates = ev.exdates ? safeJsonParse<string[]>(ev.exdates, []) : [];
    const expanded = expandCalendarEvent(
      { id: ev.id, title: busyOnlyMasked ? 'Busy' : ev.title, startAt: ev.startAt, endAt: ev.endAt, allDay: ev.allDay, timezone: ev.timezone, rrule: ev.rrule, exdates },
      start,
      cappedEnd
    );

    for (const occ of expanded) {
      items.push({
        id: `${ev.id}::${occ.originalStart.toISOString()}`,
        sourceId: ev.id,
        source: 'event',
        title: occ.title,
        eventType: ev.eventType,
        visibility: ev.visibility,
        mandatory: ev.mandatory,
        startAt: occ.startAt.toISOString(),
        endAt: occ.endAt.toISOString(),
        allDay: occ.allDay,
        timezone: occ.timezone,
        isRecurring: occ.isRecurring,
        meetingLink: busyOnlyMasked ? null : ev.meetingLink,
        description: busyOnlyMasked ? null : ev.description,
        version: ev.version,
        rsvpStatus: ev.attendees.find((a) => a.userId === session.id || a.email === session.email)?.rsvpStatus || null,
        acked: ev.acks.length > 0,
      });
    }
  }

  for (const t of tasks) {
    if (!t.dueDate) continue;
    items.push({
      id: `task::${t.id}`,
      sourceId: t.id,
      source: 'task',
      title: `${t.taskNumber}: ${t.title}`,
      eventType: 'DEADLINE',
      status: t.status,
      priority: t.priority,
      startAt: (t.startDate || t.dueDate).toISOString(),
      endAt: t.dueDate.toISOString(),
      allDay: true,
      projectId: t.projectId,
      assigneeName: t.assignee?.name || null,
    });
  }

  for (const m of milestones) {
    items.push({
      id: `ms::${m.id}`,
      sourceId: m.id,
      source: 'milestone',
      title: `Milestone: ${m.title}`,
      eventType: 'MILESTONE',
      isCompleted: m.isCompleted,
      startAt: m.dueDate.toISOString(),
      endAt: m.dueDate.toISOString(),
      allDay: true,
      projectId: m.projectId,
    });
  }

  const payload = JSON.stringify({
    window: { start: start.toISOString(), end: cappedEnd.toISOString() },
    items,
  });
  const etag = generateWeakEtag(payload);
  if (req.headers.get('if-none-match') === etag) {
    return new NextResponse(null, { status: 304, headers: { ...SECURITY_HEADERS, ETag: etag } });
  }
  return new NextResponse(payload, {
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'application/json', ETag: etag },
  });
}
