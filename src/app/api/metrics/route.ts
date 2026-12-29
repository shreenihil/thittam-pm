import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { getHostCapabilities, getRecommendedPoolSize } from '@/lib/capabilities';
import { getConcurrencyMetrics } from '@/lib/concurrency';
import { getQueueStats } from '@/lib/queue';
import { SECURITY_HEADERS } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  // Require admin session OR metrics token header so internals aren't leaked publicly
  const metricsToken = process.env.METRICS_TOKEN?.trim();
  const authHeader = req.headers.get('authorization') || '';
  const hasToken = metricsToken && authHeader === `Bearer ${metricsToken}`;
  if (!hasToken) {
    const session = await getAuthSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });
    }
  }

  const caps = getHostCapabilities();
  const concurrency = getConcurrencyMetrics();
  const memQueue = getQueueStats();
  const [pendingDbJobs, failedDbJobs, activeSessions] = await Promise.all([
    db.jobQueueItem.count({ where: { status: 'PENDING' } }).catch(() => 0),
    db.jobQueueItem.count({ where: { status: 'FAILED' } }).catch(() => 0),
    db.session.count({ where: { expiresAt: { gt: new Date() } } }).catch(() => 0),
  ]);

  const url = new URL(req.url);
  if (url.searchParams.get('format') === 'prometheus') {
    const lines = [
      '# HELP thittam_deadlock_retries_total Transient DB deadlock retries',
      '# TYPE thittam_deadlock_retries_total counter',
      `thittam_deadlock_retries_total ${concurrency.deadlockRetries}`,
      '# HELP thittam_optimistic_conflicts_total Optimistic concurrency 409 conflicts',
      '# TYPE thittam_optimistic_conflicts_total counter',
      `thittam_optimistic_conflicts_total ${concurrency.optimisticConflicts}`,
      '# HELP thittam_db_jobs_pending Pending DB-backed jobs',
      '# TYPE thittam_db_jobs_pending gauge',
      `thittam_db_jobs_pending ${pendingDbJobs}`,
      '# HELP thittam_active_sessions Active user sessions',
      '# TYPE thittam_active_sessions gauge',
      `thittam_active_sessions ${activeSessions}`,
      '# HELP thittam_process_uptime_seconds Process uptime seconds',
      '# TYPE thittam_process_uptime_seconds gauge',
      `thittam_process_uptime_seconds ${Math.floor(process.uptime())}`,
    ];
    return new NextResponse(lines.join('\n') + '\n', {
      headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; version=0.0.4' },
    });
  }

  return NextResponse.json(
    {
      hostProfile: caps.hostProfile,
      transport: caps.recommendedTransport,
      db: caps.db,
      recommendedPoolSize: getRecommendedPoolSize(caps),
      uptimeSeconds: Math.floor(process.uptime()),
      memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      activeSessions,
      dbQueue: { pending: pendingDbJobs, failed: failedDbJobs },
      inProcessQueue: memQueue,
      concurrency,
    },
    { headers: SECURITY_HEADERS }
  );
}
