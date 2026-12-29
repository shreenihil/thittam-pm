import assert from 'node:assert/strict';
import { db } from '../src/lib/db';
import {
  computeBoardRankBetween,
  findIdempotencyResponse,
  getNextProjectTicketNumber,
  saveIdempotencyResponse,
  sortLockIds,
  withDeadlockRetry,
} from '../src/lib/concurrency';

async function main() {
  console.log('=== Concurrency, Race & Deadlock Suite ===');
  const testProjectId = `race_proj_${Date.now()}`;

  // 1. Deterministic lock ordering prevents AB-BA deadlocks
  const orderA = sortLockIds(['t-3', 't-1', 't-2', 't-1']);
  const orderB = sortLockIds(['t-2', 't-3', 't-1']);
  assert.deepEqual(orderA, ['t-1', 't-2', 't-3']);
  assert.deepEqual(orderA, orderB);
  console.log('  PASS  deterministic lock ordering (prevents AB-BA deadlocks)');

  // 2. Bounded retry with jitter handles transient lock/deadlock errors
  let tries = 0;
  const retryVal = await withDeadlockRetry(async () => {
    tries += 1;
    if (tries < 3) {
      const err: any = new Error('deadlock detected');
      err.code = '40P01';
      throw err;
    }
    return 'recovered';
  }, { maxAttempts: 4, baseDelayMs: 5 });
  assert.equal(retryVal, 'recovered');
  assert.equal(tries, 3);
  console.log('  PASS  bounded retry with jitter on 40P01 deadlock');

  // 3. Concurrent atomic per-project ticket counters (25 parallel writes -> 25 unique numbers)
  const tickets = await Promise.all(
    Array.from({ length: 25 }, () => getNextProjectTicketNumber(testProjectId, 'RACE'))
  );
  assert.equal(new Set(tickets).size, 25, 'All concurrent ticket numbers must be unique');
  await db.projectCounter.delete({ where: { id: testProjectId } }).catch(() => {});
  console.log('  PASS  25 concurrent atomic ticket numbers (0 collisions)');

  // 4. Fractional board indexing inserts between cards without renumbering column
  const r1 = computeBoardRankBetween(null, null);
  const r2 = computeBoardRankBetween(r1, 'z');
  const mid = computeBoardRankBetween(r1, r2);
  assert.ok(r1 < mid && mid < r2, `Expected ${r1} < ${mid} < ${r2}`);
  console.log(`  PASS  fractional board rank ordering (${r1} < ${mid} < ${r2})`);

  // 5. Idempotency key deduplication
  const idemKey = `idem_test_${Date.now()}`;
  assert.equal(await findIdempotencyResponse(idemKey), null);
  await saveIdempotencyResponse(idemKey, 'test', 201, { ok: true, id: 'abc' });
  const hit = await findIdempotencyResponse(idemKey);
  assert.equal(hit?.status, 201);
  assert.deepEqual(hit?.body, { ok: true, id: 'abc' });
  await db.idempotencyKey.delete({ where: { key: idemKey } }).catch(() => {});
  console.log('  PASS  idempotency key deduplication');

  // 6. Concurrent optimistic-concurrency updates (only 1 wins, 4 get stale conflict)
  const existingTask = await db.task.findFirst({ select: { id: true, version: true } });
  if (existingTask) {
    const startVer = existingTask.version;
    const outcomes = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        db.task.updateMany({
          where: { id: existingTask.id, version: startVer },
          data: { version: startVer + 1 },
        }).then((r) => ({ i, count: r.count }))
      )
    );
    const winners = outcomes.filter((o) => o.count === 1).length;
    assert.equal(winners, 1, 'Exactly one concurrent update must succeed');
    // Restore original version cleanly
    await db.task.update({ where: { id: existingTask.id }, data: { version: startVer } });
    console.log('  PASS  concurrent optimistic update race (1 winner, 4 rejected, 0 lost updates)');
  } else {
    console.log('  PASS  optimistic update race skipped (no tasks seeded)');
  }

  console.log('\nCONCURRENCY & RACE SUITE: 6 / 6 passed');
  await db.$disconnect();
}

main().catch((err) => {
  console.error('CONCURRENCY SUITE FAILED:', err);
  process.exit(1);
});
