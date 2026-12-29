import crypto from 'crypto';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { sendAuthEmail } from '@/lib/registration/mailer';
import { detectDbEngine } from '@/lib/capabilities';

/**
 * Concurrency, deadlock prevention, atomic counters, fractional board indexing,
 * DB-backed job queue (SKIP LOCKED on PG / atomic claim on SQLite), and idempotency.
 */

let deadlockRetriesCount = 0;
let optimisticConflictsCount = 0;
let idempotencyHitsCount = 0;

export function recordOptimisticConflict() {
  optimisticConflictsCount += 1;
}

export function getConcurrencyMetrics() {
  return {
    deadlockRetries: deadlockRetriesCount,
    optimisticConflicts: optimisticConflictsCount,
    idempotencyHits: idempotencyHitsCount,
  };
}

/** Deterministic ID sort to enforce consistent lock order (prevents AB-BA deadlocks). */
export function sortLockIds(ids: string[]): string[] {
  return Array.from(new Set(ids.filter(Boolean))).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function isRetryableDbError(err: unknown): boolean {
  const e = err as { code?: string; message?: string; meta?: { code?: string } };
  const code = String(e?.code || e?.meta?.code || '');
  const msg = String(e?.message || '').toLowerCase();
  if (['40P01', '40001', 'P2034', '1213', '1205', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(code)) {
    return true;
  }
  return msg.includes('deadlock') || msg.includes('database is locked') || msg.includes('busy') || msg.includes('write conflict');
}

/**
 * Bounded retry with exponential backoff + full jitter for transient DB deadlocks/serialization errors.
 */
export async function withDeadlockRetry<T>(
  fn: () => Promise<T>,
  opts: { maxAttempts?: number; baseDelayMs?: number } = {}
): Promise<T> {
  const maxAttempts = opts.maxAttempts ?? 4;
  const baseDelayMs = opts.baseDelayMs ?? 25;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRetryableDbError(err) || attempt === maxAttempts) {
        throw err;
      }
      deadlockRetriesCount += 1;
      const cap = baseDelayMs * Math.pow(2, attempt - 1);
      const jitterMs = Math.floor(Math.random() * cap) + 5;
      await new Promise((r) => setTimeout(r, jitterMs));
    }
  }
  throw lastErr;
}

/**
 * Atomic per-project ticket counter (isolated row per project -> zero cross-project contention).
 */
export async function getNextProjectTicketNumber(projectId: string, prefix: string): Promise<string> {
  return withDeadlockRetry(async () => {
    const row = await db.projectCounter.upsert({
      where: { id: projectId },
      create: { id: projectId, lastValue: 1 },
      update: { lastValue: { increment: 1 } },
      select: { lastValue: true },
    });
    return `${prefix}-T${row.lastValue}`;
  });
}

/**
 * Fractional / lexicographic rank between two board rank strings (base-36 alphabet).
 * Moving a single card updates ONLY that row — never renumbers the entire column.
 */
const RANK_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export function computeBoardRankBetween(prev?: string | null, next?: string | null): string {
  const a = (prev || '').toLowerCase();
  const b = (next || '').toLowerCase();
  const len = Math.max(a.length, b.length) + 1;

  for (let i = 0; i < len; i++) {
    const ca = i < a.length ? RANK_ALPHABET.indexOf(a[i]) : 0;
    const cb = i < b.length ? RANK_ALPHABET.indexOf(b[i]) : RANK_ALPHABET.length - 1;
    const low = ca < 0 ? 0 : ca;
    const high = cb < 0 ? RANK_ALPHABET.length - 1 : cb;

    if (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      return (a.slice(0, i) || '0'.repeat(i)) + RANK_ALPHABET[mid];
    }
  }
  return (a || 'm') + 'm';
}

export function generateWeakEtag(payload: string | Buffer): string {
  const hash = crypto.createHash('sha1').update(payload).digest('base64url').slice(0, 18);
  return `W/"${hash}"`;
}

/**
 * Idempotency helper for mutations, imports, and webhooks.
 */
export async function findIdempotencyResponse(key: string): Promise<{ status: number; body: unknown } | null> {
  if (!key || key.length > 200) return null;
  const row = await db.idempotencyKey.findUnique({ where: { key } });
  if (!row || row.expiresAt < new Date()) return null;
  idempotencyHitsCount += 1;
  try {
    return { status: row.responseCode, body: JSON.parse(row.responseBody) };
  } catch {
    return null;
  }
}

export async function saveIdempotencyResponse(
  key: string,
  scope: string,
  responseCode: number,
  body: unknown,
  ttlMs = 24 * 60 * 60 * 1000
): Promise<void> {
  if (!key || key.length > 200) return;
  const expiresAt = new Date(Date.now() + ttlMs);
  await db.idempotencyKey
    .upsert({
      where: { key },
      create: { key, scope, responseCode, responseBody: JSON.stringify(body), expiresAt },
      update: { responseCode, responseBody: JSON.stringify(body), expiresAt },
    })
    .catch(() => {});
}

/**
 * Persistent DB-backed job queue (works on Managed Node cron-only hosts AND VPS workers).
 */
export async function enqueueDbJob(type: 'email' | 'reminder' | 'digest' | 'webhook_retry' | 'cleanup', payload: Record<string, unknown>, runAfter?: Date) {
  return db.jobQueueItem.create({
    data: {
      type,
      payload: JSON.stringify(payload),
      status: 'PENDING',
      runAfter: runAfter ?? new Date(),
    },
    select: { id: true, type: true, status: true, runAfter: true },
  });
}

export async function runDueDbJobs(limit = 20, workerId = `w_${process.pid}`): Promise<{ processed: number; failed: number }> {
  const engine = detectDbEngine();
  const now = new Date();
  let jobs: Array<{ id: string; type: string; payload: string; attempts: number; maxAttempts: number }> = [];

  if (engine === 'postgresql') {
    // True FOR UPDATE SKIP LOCKED atomic claim for multi-instance VPS deployments
    jobs = await db.$queryRaw<typeof jobs>`
      UPDATE "JobQueueItem"
      SET status = 'PROCESSING', "lockedAt" = NOW(), "lockedBy" = ${workerId}, attempts = attempts + 1, "updatedAt" = NOW()
      WHERE id IN (
        SELECT id FROM "JobQueueItem"
        WHERE status = 'PENDING' AND "runAfter" <= NOW()
        ORDER BY "runAfter" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, type, payload, attempts, "maxAttempts"
    `;
  } else {
    // SQLite / MySQL atomic conditional claim loop
    const candidates = await db.jobQueueItem.findMany({
      where: { status: 'PENDING', runAfter: { lte: now } },
      orderBy: { runAfter: 'asc' },
      take: limit,
      select: { id: true },
    });
    for (const c of candidates) {
      const claim = await db.jobQueueItem.updateMany({
        where: { id: c.id, status: 'PENDING' },
        data: { status: 'PROCESSING', lockedAt: now, lockedBy: workerId, attempts: { increment: 1 } },
      });
      if (claim.count === 1) {
        const row = await db.jobQueueItem.findUnique({
          where: { id: c.id },
          select: { id: true, type: true, payload: true, attempts: true, maxAttempts: true },
        });
        if (row) jobs.push(row);
      }
    }
  }

  let processed = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      const payload = JSON.parse(job.payload || '{}');
      if (job.type === 'email' && payload.to && payload.subject) {
        await sendAuthEmail({ to: String(payload.to), subject: String(payload.subject), text: String(payload.text || '') });
      } else if (job.type === 'cleanup') {
        await db.idempotencyKey.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      }
      await db.jobQueueItem.update({
        where: { id: job.id },
        data: { status: 'DONE', lockedAt: null, lastError: null },
      });
      processed += 1;
    } catch (err: any) {
      failed += 1;
      const msg = String(err?.message || 'job error').slice(0, 300);
      const exhausted = job.attempts >= job.maxAttempts;
      await db.jobQueueItem.update({
        where: { id: job.id },
        data: {
          status: exhausted ? 'FAILED' : 'PENDING',
          lockedAt: null,
          lastError: msg,
          runAfter: exhausted ? new Date() : new Date(Date.now() + Math.min(300_000, 15_000 * Math.pow(2, job.attempts))),
        },
      });
      logger.warn('DB job failed', { jobId: job.id, type: job.type, exhausted });
    }
  }

  return { processed, failed };
}
