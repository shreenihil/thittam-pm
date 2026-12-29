import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  constantTimeHexEqual,
  deriveServerVerifier,
  deriveVaultWrapKey,
  generatePassphraseSuggestion,
  generateRecoveryToken,
  getRecoveryTokenLastGroup,
  hashServerVerifier,
  normalizeRecoveryToken,
  validateRecoveryTokenChecksum,
} from '../src/lib/registration/recoveryToken';
import {
  addEncryptedRecord,
  createLocalVaultProfile,
  migrateLegacyRecoveryKey,
  readAllEncryptedRecords,
  reWrapLocalVaultPassphrase,
  unlockLocalVault,
  type LocalVaultV2,
} from '../src/lib/registration/localOnlyVault';
import { validateBackendUrl } from '../src/lib/registration/ssrf';

async function run() {
  let passed = 0;
  const test = async (name: string, fn: () => Promise<void> | void) => {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  };

  console.log('=== Recovery Token, Passphrase & Self-Hosting Suite ===');

  await test('1. CSPRNG Recovery Token has >=256-bit entropy, valid checksum, and catches typos', () => {
    const token = generateRecoveryToken();
    const check = validateRecoveryTokenChecksum(token);
    assert.equal(check.valid, true, 'fresh token checksum must be valid');
    assert.equal(check.normalized.length, 54, '52 payload chars (260 bits) + 2 checksum chars');
    // Flip a character -> checksum MUST fail
    const chars = check.normalized.split('');
    chars[5] = chars[5] === 'A' ? 'B' : 'A';
    const tampered = validateRecoveryTokenChecksum(chars.join(''));
    assert.equal(tampered.valid, false, 'single-char typo must fail checksum');
    assert.ok(getRecoveryTokenLastGroup(token).length >= 2);
  });

  await test('2. HKDF key separation produces distinct server verifier vs vault wrap key', async () => {
    const token = generateRecoveryToken();
    const verifier = await deriveServerVerifier(token);
    const wrapKey = await deriveVaultWrapKey(token);
    assert.equal(verifier.length, 64);
    assert.equal(wrapKey.length, 64);
    assert.notEqual(verifier, wrapKey, 'HKDF outputs must be cryptographically independent');
    // Hashing the verifier with a per-user salt never equals raw verifier or wrap key
    const { hash, salt } = await hashServerVerifier(verifier);
    assert.notEqual(hash, verifier);
    assert.notEqual(hash, wrapKey);
    const recomputed = await hashServerVerifier(verifier, salt);
    assert.equal(constantTimeHexEqual(hash, recomputed.hash), true);
    assert.equal(constantTimeHexEqual(hash, wrapKey), false);
  });

  await test('3. Bundled wordlist generates readable 4-5 word passphrases (>=12 chars)', () => {
    const p4 = generatePassphraseSuggestion(4);
    const p5 = generatePassphraseSuggestion(5);
    assert.equal(p4.split(' ').length, 4);
    assert.equal(p5.split(' ').length, 5);
    assert.ok(p4.length >= 12);
    assert.notEqual(p4, generatePassphraseSuggestion(4));
  });

  await test('4. Local vault v2 uses HKDF Recovery Token and re-wraps DEK without losing records', async () => {
    const { vault, recoveryKey, rawDek } = await createLocalVaultProfile({
      displayName: 'Alex Local',
      passphrase: 'river cedar lantern harbor',
      remindPassphraseEnabled: true,
      iterations: 600_000,
    });
    assert.equal(vault.recoveryScheme, 'hkdf-token-v1');
    assert.equal(validateRecoveryTokenChecksum(recoveryKey).valid, true);
    await addEncryptedRecord(vault, rawDek, { kind: 'project', title: 'Clinic Rollout', payload: { ok: true } });

    const rewrap = await reWrapLocalVaultPassphrase(vault, recoveryKey, 'meadow pebble window compass');
    assert.equal(rewrap.ok, true);
    assert.ok(rewrap.vault && rewrap.newRecoveryToken && rewrap.rawDek);
    assert.notEqual(normalizeRecoveryToken(rewrap.newRecoveryToken!), normalizeRecoveryToken(recoveryKey));

    // Old passphrase & old recovery token must fail on rotated vault
    const oldPassTry = await unlockLocalVault({ ...rewrap.vault! }, 'river cedar lantern harbor', 'passphrase');
    assert.equal(oldPassTry.ok, false);
    const oldTokTry = await unlockLocalVault({ ...rewrap.vault! }, recoveryKey, 'recovery');
    assert.equal(oldTokTry.ok, false);

    // New passphrase unlocks and preserves all records identically
    const newUnlock = await unlockLocalVault({ ...rewrap.vault! }, 'meadow pebble window compass', 'passphrase');
    assert.equal(newUnlock.ok, true);
    const records = await readAllEncryptedRecords(rewrap.vault!, newUnlock.dek!);
    assert.equal(records.length, 1);
    assert.equal(records[0].title, 'Clinic Rollout');
  });

  await test('5. Legacy local recovery key migrates cleanly to HKDF Recovery Token with zero data loss', async () => {
    // Build a synthetic legacy vault (recoveryScheme undefined, raw string wrap)
    const { vault, rawDek } = await createLocalVaultProfile({
      displayName: 'Legacy User',
      passphrase: 'cedar lantern bridge canyon',
      iterations: 600_000,
    });
    await addEncryptedRecord(vault, rawDek, { kind: 'task', title: 'Keep Me Safe', payload: { legacy: true } });
    const legacyVault: LocalVaultV2 = { ...vault, recoveryScheme: 'legacy' };

    const migrated = await migrateLegacyRecoveryKey(legacyVault, rawDek);
    assert.equal(migrated.migrated, true);
    assert.equal(migrated.vault.recoveryScheme, 'hkdf-token-v1');
    assert.equal(validateRecoveryTokenChecksum(migrated.newRecoveryToken).valid, true);

    const unlocked = await unlockLocalVault({ ...migrated.vault }, migrated.newRecoveryToken, 'recovery');
    assert.equal(unlocked.ok, true);
    const recs = await readAllEncryptedRecords(migrated.vault, unlocked.dek!);
    assert.equal(recs.length, 1);
    assert.equal(recs[0].title, 'Keep Me Safe');
  });

  await test('6. SSRF guard allows localhost/LAN for self-hosting wizard but blocks cloud metadata IPs', () => {
    assert.equal(validateBackendUrl('http://localhost:3000', true).valid, true);
    assert.equal(validateBackendUrl('https://pm.example.com/', true).normalizedUrl, 'https://pm.example.com');
    assert.equal(validateBackendUrl('http://169.254.169.254/latest/meta-data', true).valid, false);
    assert.equal(validateBackendUrl('http://pm.example.com', true).valid, false);
  });

  await test('7. Recovery routes enforce no-referrer, no-store, step-up auth, and self-host scripts exist', () => {
    const rtRoute = fs.readFileSync('src/app/api/auth/recovery-token/route.ts', 'utf8');
    const fpRoute = fs.readFileSync('src/app/api/auth/forgot-password/route.ts', 'utf8');
    assert.ok(rtRoute.includes("'Referrer-Policy': 'no-referrer'"));
    assert.ok(rtRoute.includes("'Cache-Control': 'no-store'"));
    assert.ok(rtRoute.includes('comparePassword'));
    assert.ok(fpRoute.includes('constantTimeHexEqual'));
    assert.ok(fpRoute.includes('tx.session.deleteMany'));
    for (const f of ['start.sh', 'start.bat', 'Caddyfile', 'scripts/install_cloud.sh', 'scripts/doctor.sh']) {
      assert.equal(fs.existsSync(f), true, `${f} must exist`);
    }
  });

  console.log(`\nALL ${passed} RECOVERY TESTS PASSED`);
}

run().catch((err) => {
  console.error('RECOVERY SUITE FAILED:', err);
  process.exit(1);
});
