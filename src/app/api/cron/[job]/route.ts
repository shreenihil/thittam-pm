import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { runDueDbJobs } from '@/lib/concurrency';
import { safeTokenEqual, SECURITY_HEADERS } from '@/lib/security';
import { applyRateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

/**
 * Secret-protected cron endpoints for Managed Node.js / cPanel / GoDaddy / Hostinger cron panels.
 * Pass header `x-cron-secret: <CRON_SECRET>` or `Authorization: Bearer <CRON_SECRET>`.
 */
async function handleCron(req: Request, job: string) {
  const rl = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: `cron_${job}` });
  if (!rl.isAllowed) return rl.response!;

  const expected = process.env.CRON_SECRET?.trim() || '';
  if (!expected) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured in environment variables.' },
      { status: 503, headers: SECURITY_HEADERS }
    );
  }
  const auth = req.headers.get('authorization') || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const provided = req.headers.get('x-cron-secret') || bearer;

  if (!safeTokenEqual(provided, expected)) {
    return NextResponse.json({ error: 'Invalid cron secret.' }, { status: 401, headers: SECURITY_HEADERS });
  }

  const startedAt = Date.now();
  if (job === 'jobs') {
    const res = await runDueDbJobs(25, `cron_${process.pid}`);
    return NextResponse.json({ ok: true, job, ...res, ms: Date.now() - startedAt }, { headers: SECURITY_HEADERS });
  }

  if (job === 'reminders') {
    const now = new Date();
    const pending = await db.calendarReminder.findMany({
      where: { sentAt: null },
      include: { event: { select: { id: true, title: true, startAt: true, cancelled: true } } },
      take: 50,
    });
    let fired = 0;
    for (const r of pending) {
      if (r.event.cancelled) {
        await db.calendarReminder.update({ where: { id: r.id }, data: { sentAt: now } });
        continue;
      }
      const triggerAt = r.event.startAt.getTime() - r.minutesBefore * 60 * 1000;
      if (triggerAt <= now.getTime()) {
        // Idempotent mark-sent before notification write
        const claim = await db.calendarReminder.updateMany({
          where: { id: r.id, sentAt: null },
          data: { sentAt: now },
        });
        if (claim.count === 1) {
          await db.notification.create({
            data: {
              userId: r.userId,
              type: 'reminder',
              message: `Upcoming: ${r.event.title} (${r.event.startAt.toISOString().slice(0, 16).replace('T', ' ')} UTC)`,
              link: `/calendar?eventId=${r.event.id}`,
            },
          });
          fired += 1;
        }
      }
    }
    return NextResponse.json({ ok: true, job, checked: pending.length, fired, ms: Date.now() - startedAt }, { headers: SECURITY_HEADERS });
  }

  if (job === 'digests') {
    const unreadCount = await db.notification.count({ where: { isRead: false } });
    return NextResponse.json({ ok: true, job, unreadNotifications: unreadCount, ms: Date.now() - startedAt }, { headers: SECURITY_HEADERS });
  }

  if (job === 'cleanup') {
    const now = new Date();
    const [expiredKeys, expiredSessions] = await Promise.all([
      db.idempotencyKey.deleteMany({ where: { expiresAt: { lt: now } } }),
      db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    ]);
    return NextResponse.json(
      { ok: true, job, expiredIdempotencyKeys: expiredKeys.count, expiredSessions: expiredSessions.count, ms: Date.now() - startedAt },
      { headers: SECURITY_HEADERS }
    );
  }

  return NextResponse.json({ error: `Unknown cron job "${job}". Valid: jobs, reminders, digests, cleanup.` }, { status: 404, headers: SECURITY_HEADERS });
}

export async function POST(req: Request, { params }: { params: { job: string } }) {
  return handleCron(req, params.job);
}

export async function GET(req: Request, { params }: { params: { job: string } }) {
  return handleCron(req, params.job);
}
