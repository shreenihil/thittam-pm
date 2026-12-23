import assert from 'node:assert/strict';
import { TrialSandboxAdapter } from '../src/lib/trial/TrialSandboxAdapter';
import { createInitialTrialState, TRIAL_ROLES } from '../src/lib/trial/trialSeedData';

async function main() {
  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => void | Promise<void>) {
    try {
      await fn();
      console.log(`✅ PASS: ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`❌ FAIL: ${name} -> ${err?.message}`);
      failed++;
    }
  }

  await test('Seed contains Acme Demo Corp, 4 depts, 14 @example-demo.local users, 5 projects (1 archived), 48 tasks', () => {
    const s = createInitialTrialState('ADMIN');
    assert.equal(s.workspaceName, 'Acme Demo Corp');
    assert.equal(s.departments.length, 4);
    assert.equal(s.users.length, 14);
    assert.ok(s.users.every((u) => u.email.endsWith('@example-demo.local')));
    assert.equal(s.projects.length, 5);
    assert.equal(s.projects.filter((p) => p.status === 'ARCHIVED').length, 1);
    assert.equal(s.tasks.length, 48);
    assert.equal(s.wikiPages.length, 4);
    assert.equal(s.automations.length, 4);
    assert.equal(TRIAL_ROLES.length, 6);
  });

  await test('Initial hash-chained audit log passes integrity verification', () => {
    const adapter = new TrialSandboxAdapter('ADMIN');
    const check = adapter.verifyAuditChain();
    assert.equal(check.intact, true);
    assert.ok(check.count >= 5);
  });

  await test('RBAC: Viewer is strictly read-only (403 on all mutations & uploads)', async () => {
    const adapter = new TrialSandboxAdapter('VIEWER');
    assert.equal(adapter.createProject({ name: 'X', key: 'X', departmentId: 'dept-eng', budgetUsd: 1, visibility: 'PUBLIC' }).status, 403);
    assert.equal(adapter.moveTaskStatus('t-eng-101', 'DONE').status, 403);
    assert.equal(adapter.addComment('t-eng-101', 'hi').status, 403);
    assert.equal(adapter.logTime('t-eng-101', 1, 'x').status, 403);
    assert.equal(adapter.inviteUser('Bob', 'bob@example-demo.local', 'MEMBER', 'dept-eng').status, 403);
    assert.equal(adapter.updateAllowlist(['other.com']).status, 403);
    let uploadStatus = 0;
    try {
      await adapter.storeFile('test.txt', new Uint8Array([1, 2, 3]), 'text/plain');
    } catch (e: any) {
      uploadStatus = e?.status;
    }
    assert.equal(uploadStatus, 403);
  });

  await test('RBAC: HOD scoped to dept, blocked from Admin settings & invites', () => {
    const adapter = new TrialSandboxAdapter('HOD');
    assert.equal(adapter.createProject({ name: 'Cross', key: 'CRS', departmentId: 'dept-mkt', budgetUsd: 100, visibility: 'DEPARTMENT' }).status, 403);
    assert.equal(adapter.createProject({ name: 'Eng', key: 'ENG2', departmentId: 'dept-eng', budgetUsd: 100, visibility: 'DEPARTMENT' }).status, 201);
    assert.equal(adapter.updateAllowlist(['x.com']).status, 403);
    assert.equal(adapter.inviteUser('A', 'a@example-demo.local', 'MEMBER', 'dept-eng').status, 403);
  });

  await test('RBAC: Archived project blocks task mutations', () => {
    const adapter = new TrialSandboxAdapter('ADMIN');
    assert.equal(adapter.moveTaskStatus('t-leg-501', 'TODO').status, 403);
  });

  await test('StorageAdapter mock upload/read/delete works without disk/S3', async () => {
    const adapter = new TrialSandboxAdapter('PM');
    const backend = await adapter.storeFile('k1.txt', new TextEncoder().encode('hello'), 'text/plain', { fileName: 'hello.txt' });
    assert.equal(backend, 'sandbox');
    const bytes = await adapter.readStoredFile('k1.txt');
    assert.equal(new TextDecoder().decode(bytes!), 'hello');
    await adapter.deleteStoredFile('k1.txt');
    assert.equal(await adapter.readStoredFile('k1.txt'), null);
  });

  await test('Switch role, reset sample data, and audit chain stays intact', () => {
    const adapter = new TrialSandboxAdapter('HR');
    const inv = adapter.inviteUser('New Hire', 'newhire@example-demo.local', 'MEMBER', 'dept-eng');
    assert.equal(inv.status, 201);
    assert.equal(adapter.verifyAuditChain().intact, true);
    adapter.switchRole('ADMIN');
    assert.equal(adapter.getState().activeRole, 'ADMIN');
    const reset = adapter.resetData();
    assert.equal(reset.users.length, 14);
    assert.equal(adapter.verifyAuditChain().intact, true);
  });

  await test('Project detail itinerary mutations enforce RBAC and archived lock', () => {
    const viewer = new TrialSandboxAdapter('VIEWER');
    assert.equal(viewer.updateProjectStatus('prj-eng-1', 'ON_HOLD').status, 403);
    assert.equal(viewer.toggleMilestone('prj-eng-1', 'ms-2').status, 403);
    assert.equal(viewer.addMilestone('prj-eng-1', 'Test MS', '2027-02-01').status, 403);

    const admin = new TrialSandboxAdapter('ADMIN');
    assert.equal(admin.addMilestone('prj-eng-2', 'Locked MS', '2027-02-01').status, 403);
    assert.equal(admin.addMilestone('prj-eng-1', 'Canary Rollout', '2027-01-10').status, 201);
    assert.equal(admin.toggleMilestone('prj-eng-1', 'ms-2').status, 200);
    assert.equal(admin.updateProjectStatus('prj-hr-1', 'ACTIVE').status, 200);
    assert.equal(admin.verifyAuditChain().intact, true);
  });

  console.log(`\nTRIAL SANDBOX SUITE: ${passed} / ${passed + failed} passed (${failed} failures)`);
  if (failed > 0) process.exit(1);
}

main();
