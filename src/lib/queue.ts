import { logger } from './logger';

/**
 * Lightweight bounded in-process async job queue with retry & dead-letter tracking.
 * Designed so non-critical side effects (emails, exports, cleanup) never block HTTP responses.
 * Swap dispatch layer to BullMQ/Redis Streams in multi-node deployments via REDIS_URL.
 */

export interface QueuedJob<T = unknown> {
  id: string;
  type: string;
  payload: T;
  attempts: number;
  maxAttempts: number;
  enqueuedAt: number;
}

type JobHandler<T = any> = (payload: T) => Promise<void>;

const handlers = new Map<string, JobHandler>();
const deadLetters: Array<{ job: QueuedJob; error: string; failedAt: string }> = [];
const MAX_DEAD_LETTERS = 200;
let activeJobs = 0;
const MAX_CONCURRENCY = 8;
const pendingQueue: QueuedJob[] = [];
const MAX_QUEUE_LENGTH = 1000;

export function registerJobHandler<T = any>(type: string, handler: JobHandler<T>) {
  handlers.set(type, handler);
}

async function processNext() {
  if (activeJobs >= MAX_CONCURRENCY || pendingQueue.length === 0) return;
  const job = pendingQueue.shift();
  if (!job) return;

  const handler = handlers.get(job.type);
  if (!handler) {
    logger.warn('No queue handler registered for job type', { type: job.type, id: job.id });
    return;
  }

  activeJobs += 1;
  try {
    job.attempts += 1;
    await handler(job.payload);
  } catch (err: any) {
    const message = err?.message || String(err);
    if (job.attempts < job.maxAttempts) {
      const backoffMs = Math.min(5000, 200 * Math.pow(2, job.attempts));
      setTimeout(() => {
        if (pendingQueue.length < MAX_QUEUE_LENGTH) {
          pendingQueue.push(job);
          void processNext();
        }
      }, backoffMs).unref?.();
    } else {
      logger.error('Queued job exhausted retries', { type: job.type, id: job.id, error: message });
      deadLetters.push({ job, error: message, failedAt: new Date().toISOString() });
      if (deadLetters.length > MAX_DEAD_LETTERS) deadLetters.shift();
    }
  } finally {
    activeJobs -= 1;
    void processNext();
  }
}

export function enqueueJob<T = unknown>(type: string, payload: T, maxAttempts = 3): { queued: boolean; jobId: string } {
  const jobId = `${type}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  if (pendingQueue.length >= MAX_QUEUE_LENGTH) {
    logger.warn('Queue saturated, dropping job', { type, jobId });
    return { queued: false, jobId };
  }
  pendingQueue.push({
    id: jobId,
    type,
    payload,
    attempts: 0,
    maxAttempts,
    enqueuedAt: Date.now(),
  });
  setImmediate(() => {
    void processNext();
  });
  return { queued: true, jobId };
}

export function getQueueStats() {
  return {
    pending: pendingQueue.length,
    active: activeJobs,
    deadLetters: deadLetters.length,
    registeredHandlers: Array.from(handlers.keys()),
  };
}
