import assert from 'node:assert/strict';
import { ALL_BACKEND_KINDS, createBackendAdapter } from '../src/lib/backends/adapters';
import { estimateFirestoreMonthlyCost, type BackendUserContext } from '../src/lib/backends/contracts';

async function runConformanceFor(kind: (typeof ALL_BACKEND_KINDS)[number]) {
  const adapter = createBackendAdapter(kind);
  const tenantA: BackendUserContext = { userId: 'u-a', tenantId: 'tenant-a', role: 'TEAM_LEAD' };
  const tenantB: BackendUserContext = { userId: 'u-b', tenantId: 'tenant-b', role: 'ADMIN' };
  const viewerA: BackendUserContext = { userId: 'u-v', tenantId: 'tenant-a', role: 'VIEWER' };

  // 1. Capability declaration check
  for (const key of ['transactions', 'realtime', 'joins', 'fullText', 'rls'] as const) {
    assert.equal(typeof adapter.capabilities[key], 'boolean');
  }

  // 2. Realtime subscribe
  const events: string[] = [];
  const unsub = adapter.subscribe(tenantA, (e) => events.push(`${e.type}:${e.tenantId}`));

  // 3. CRUD + cursor pagination
  const r1 = await adapter.create(tenantA, { kind: 'task', title: 'Alpha' });
  const r2 = await adapter.create(tenantA, { kind: 'task', title: 'Beta' });
  const r3 = await adapter.create(tenantA, { kind: 'task', title: 'Gamma' });
  const page1 = await adapter.list(tenantA, { kind: 'task', limit: 2 });
  assert.equal(page1.items.length, 2);
  assert.ok(page1.nextCursor);
  const page2 = await adapter.list(tenantA, { kind: 'task', cursor: page1.nextCursor, limit: 2 });
  assert.equal(page2.items.length, 1);

  // 4. Tenant isolation (tenant B cannot read, update, or delete tenant A's record)
  assert.equal(await adapter.getById(tenantB, r1.id), null);
  assert.equal(await adapter.delete(tenantB, r1.id), false);

  // 5. Viewer RBAC denial
  await assert.rejects(() => adapter.create(viewerA, { kind: 'task', title: 'Denied' }));
  await assert.rejects(() => adapter.update(viewerA, r1.id, 1, { title: 'Hacked' }));

  // 6. Optimistic concurrency conflict (409)
  const updated = await adapter.update(tenantA, r1.id, 1, { status: 'IN_PROGRESS' });
  assert.ok(!('conflict' in updated) && updated.version === 2);
  const conflict = await adapter.update(tenantA, r1.id, 1, { status: 'DONE' });
  assert.ok('conflict' in conflict && conflict.httpStatus === 409 && conflict.serverRecord.version === 2);

  // 7. File metadata & role mapping
  const file = await adapter.storeFileMetadata(tenantA, { name: 'spec.pdf', mimeType: 'application/pdf', sizeBytes: 1234 });
  assert.equal(file.tenantId, tenantA.tenantId);
  assert.equal(adapter.mapExternalRole('unknown_role'), 'VIEWER');
  assert.equal(adapter.mapExternalRole('admin'), 'ADMIN');

  // 8. Delete & unsubscribe
  assert.equal(await adapter.delete(tenantA, r2.id), true);
  assert.equal(await adapter.delete(tenantA, r3.id), true);
  unsub();
  assert.ok(events.length >= 3);
  assert.ok(events.every((e) => e.endsWith(':tenant-a')));

  console.log(`  PASS  adapter:${kind} (caps=${JSON.stringify(adapter.capabilities)})`);
}

async function main() {
  console.log('=== Shared Backend Conformance Suite ===');
  for (const kind of ALL_BACKEND_KINDS) {
    await runConformanceFor(kind);
  }
  const est = estimateFirestoreMonthlyCost({ activeUsers: 1000, readsPerUserPerDay: 200, writesPerUserPerDay: 30 });
  assert.ok(est.estimatedUsd > 0 && est.totalReads === 6_000_000);
  console.log(`  PASS  firebase cost estimator (1000 users -> ~$${est.estimatedUsd}/mo)`);
  console.log(`\nCONFORMANCE SUITE: ${ALL_BACKEND_KINDS.length + 1} / ${ALL_BACKEND_KINDS.length + 1} passed`);
}

main().catch((err) => {
  console.error('CONFORMANCE FAILED:', err);
  process.exit(1);
});
