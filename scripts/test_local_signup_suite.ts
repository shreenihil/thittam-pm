import assert from 'node:assert/strict';
import {
  addEncryptedRecord,
  createLocalVaultProfile,
  exportEncryptedArchive,
  generateUuidV7,
  importEncryptedArchive,
  PBKDF2_ITERATIONS,
  readAllEncryptedRecords,
  unlockLocalVault,
  zeroKeyMaterial,
} from '../src/lib/registration/localOnlyVault';
import { validateBackendUrl } from '../src/lib/registration/ssrf';
import {
  buildDryRunSummary,
  chunkRecords,
  computeRecordsChecksum,
  resolveContentConflict,
} from '../src/lib/registration/migration';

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

  console.log('=== Thittam PM Local-First Sign-Up & Migration Suite ===');

  await test('PBKDF2 default iterations >= 600,000', () => {
    assert.ok(PBKDF2_ITERATIONS >= 600_000);
  });

  await test('generateUuidV7 produces valid RFC 9562 v7 unique monotonic IDs', () => {
    const a = generateUuidV7(1700000000000);
    const b = generateUuidV7(1700000000005);
    assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.notEqual(a, b);
    assert.ok(b > a);
  });

  await test('Create -> encrypt records (unique IV) -> lock (zero DEK) -> unlock (passphrase & recovery)', async () => {
    const { vault, recoveryKey, rawDek } = await createLocalVaultProfile({
      displayName: 'Local Alice',
      email: 'alice@local.test',
      passphrase: 'correct horse battery staple',
      wipeAfterFailures: null,
    });
    assert.equal(vault.localRole, 'LOCAL_OWNER');
    assert.equal(vault.iterations, PBKDF2_ITERATIONS);

    const r1 = await addEncryptedRecord(vault, rawDek, { kind: 'project', title: 'Alpha', payload: { desc: 'Secret' } });
    const r2 = await addEncryptedRecord(vault, rawDek, { kind: 'task', title: 'Beta', payload: { projectId: r1.id } });
    assert.notEqual(vault.records[0].encrypted.ivB64, vault.records[1].encrypted.ivB64);

    // Zero key on lock
    zeroKeyMaterial(rawDek);
    assert.ok(rawDek.every((b) => b === 0));

    // Unlock via passphrase
    const okPass = await unlockLocalVault(vault, 'correct horse battery staple', 'passphrase');
    assert.equal(okPass.ok, true);
    const dec = await readAllEncryptedRecords(vault, okPass.dek!);
    assert.equal(dec.length, 2);
    assert.equal(dec[1].id, r2.id);

    // Unlock via recovery key
    const okRec = await unlockLocalVault(vault, recoveryKey, 'recovery');
    assert.equal(okRec.ok, true);

    // Export / Import round-trip
    const archive = exportEncryptedArchive(vault);
    const imported = importEncryptedArchive(archive);
    assert.equal(imported.profileId, vault.profileId);
    assert.equal(imported.records.length, 2);

    // Tamper detection (flip ciphertext char)
    const tampered = importEncryptedArchive(archive);
    const origCt = tampered.records[0].encrypted.ciphertextB64;
    tampered.records[0].encrypted.ciphertextB64 = (origCt[0] === 'A' ? 'B' : 'A') + origCt.slice(1);
    let threw = false;
    try {
      await readAllEncryptedRecords(tampered, okRec.dek!);
    } catch {
      threw = true;
    }
    assert.equal(threw, true);
    zeroKeyMaterial(okPass.dek);
    zeroKeyMaterial(okRec.dek);
  });

  await test('Wrong-passphrase exponential backoff and optional wipe-after-N-failures', async () => {
    const { vault } = await createLocalVaultProfile({
      displayName: 'Backoff Bob',
      passphrase: 'a very long vault passphrase',
      wipeAfterFailures: 3,
    });
    vault.records.push({ id: generateUuidV7(), kind: 'note', updatedAt: new Date().toISOString(), encrypted: { ivB64: 'AA==', ciphertextB64: 'AA==' } });

    const f1 = await unlockLocalVault(vault, 'wrong-1', 'passphrase');
    assert.equal(f1.ok, false);
    assert.ok((f1.retryAfterMs || 0) >= 2000);
    // Immediate retry rejected by active backoff lock
    const blocked = await unlockLocalVault(vault, 'a very long vault passphrase', 'passphrase');
    assert.equal(blocked.ok, false);

    // Clear lock window to simulate waiting for next attempt
    vault.lockedUntilMs = 0;
    await unlockLocalVault(vault, 'wrong-2', 'passphrase');
    vault.lockedUntilMs = 0;
    const wiped = await unlockLocalVault(vault, 'wrong-3', 'passphrase');
    assert.equal(wiped.wiped, true);
    assert.equal(vault.records.length, 0);
  });

  await test('SSRF URL blocker rejects metadata IPs, private IPs, file://, and non-HTTPS remote URLs', () => {
    assert.equal(validateBackendUrl('http://169.254.169.254/latest/meta-data').valid, false);
    assert.equal(validateBackendUrl('file:///etc/passwd').valid, false);
    assert.equal(validateBackendUrl('http://pm.example.com').valid, false);
    assert.equal(validateBackendUrl('https://user:pass@pm.example.com').valid, false);
    assert.equal(validateBackendUrl('https://10.0.0.5', false).valid, false);
    assert.equal(validateBackendUrl('http://localhost:3000').valid, true);
    assert.equal(validateBackendUrl('https://pm.example.com').valid, true);
  });

  await test('Migration dry-run summary, chunking, SHA-256 checksum & conflict resolution', async () => {
    const sample = [
      { id: generateUuidV7(1), kind: 'project' as const, title: 'P1', payload: {}, updatedAt: '2026-12-20T00:00:00Z' },
      { id: generateUuidV7(2), kind: 'task' as const, title: 'T1', payload: {}, updatedAt: '2026-12-22T00:00:00Z' },
    ];
    const summary = buildDryRunSummary(sample);
    assert.equal(summary.total, 2);
    assert.equal(summary.byKind.project, 1);
    assert.equal(chunkRecords(sample, 1).length, 2);
    const c1 = await computeRecordsChecksum(sample);
    const c2 = await computeRecordsChecksum([...sample].reverse());
    assert.equal(c1, c2); // deterministic regardless of order
    assert.equal(resolveContentConflict('2026-12-22T00:00:00Z', '2026-12-20T00:00:00Z'), 'local');
    assert.equal(resolveContentConflict('2026-12-19T00:00:00Z', '2026-12-20T00:00:00Z'), 'server');
  });

  console.log(`\nLOCAL SIGN-UP SUITE: ${passed} / ${passed + failed} passed (${failed} failures)`);
  if (failed > 0) process.exit(1);
}

main();
