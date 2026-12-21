import crypto from 'crypto';
import { db } from '@/lib/db';

const GENESIS_HASH = '0'.repeat(64);

export function computeAuditHash(payload: {
  seq: number;
  action: string;
  actorEmail: string;
  targetEmail: string | null;
  ipAddress: string | null;
  meta: string | null;
  prevHash: string;
}): string {
  const canonical = [
    payload.seq,
    payload.action,
    payload.actorEmail,
    payload.targetEmail ?? '',
    payload.ipAddress ?? '',
    payload.meta ?? '',
    payload.prevHash,
  ].join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Appends a tamper-evident hash-chained AuthAuditLog entry.
 * NEVER pass raw tokens, passwords, or secrets into `meta`.
 */
export async function appendAuthAudit(entry: {
  action: string;
  actorEmail: string;
  targetEmail?: string | null;
  ipAddress?: string | null;
  meta?: Record<string, unknown> | null;
}) {
  const metaStr = entry.meta ? JSON.stringify(entry.meta) : null;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const latest = await db.authAuditLog.findFirst({
        orderBy: { seq: 'desc' },
        select: { seq: true, hash: true },
      });
      const seq = (latest?.seq ?? 0) + 1;
      const prevHash = latest?.hash ?? GENESIS_HASH;
      const hash = computeAuditHash({
        seq,
        action: entry.action,
        actorEmail: entry.actorEmail,
        targetEmail: entry.targetEmail ?? null,
        ipAddress: entry.ipAddress ?? null,
        meta: metaStr,
        prevHash,
      });

      return await db.authAuditLog.create({
        data: {
          seq,
          action: entry.action,
          actorEmail: entry.actorEmail,
          targetEmail: entry.targetEmail ?? null,
          ipAddress: entry.ipAddress ?? null,
          meta: metaStr,
          prevHash,
          hash,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && attempt < 4) continue;
      throw err;
    }
  }
  throw new Error('Failed to append auth audit entry under contention');
}

export async function verifyAuthAuditChain(): Promise<{ intact: boolean; count: number; brokenAt?: number }> {
  const rows = await db.authAuditLog.findMany({ orderBy: { seq: 'asc' } });
  let expectedPrev = GENESIS_HASH;
  for (const row of rows) {
    if (row.prevHash !== expectedPrev) {
      return { intact: false, count: rows.length, brokenAt: row.seq };
    }
    const recomputed = computeAuditHash({
      seq: row.seq,
      action: row.action,
      actorEmail: row.actorEmail,
      targetEmail: row.targetEmail,
      ipAddress: row.ipAddress,
      meta: row.meta,
      prevHash: row.prevHash,
    });
    if (recomputed !== row.hash) {
      return { intact: false, count: rows.length, brokenAt: row.seq };
    }
    expectedPrev = row.hash;
  }
  return { intact: true, count: rows.length };
}
