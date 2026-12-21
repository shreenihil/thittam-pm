import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import {
  normalizeAndValidateEmail,
  isDisposableEmail,
  isEmailAllowedByAllowlist,
  validateSignupPassword,
  createOneTimeToken,
  hashToken,
  compareTokenHashes,
  pickAllowlistedFields,
} from '../src/lib/registration/security';
import { encryptLocalProfile, decryptLocalProfile } from '../src/lib/registration/localOnlyVault';
import { computeAuditHash, verifyAuthAuditChain } from '../src/lib/registration/audit';
import { getRegistrationAdapter, PrismaRegistrationAdapter } from '../src/lib/registration/adapters';
import { updateRegistrationSettings, getRegistrationSettings } from '../src/lib/registration/settings';

const prisma = new PrismaClient();

async function main() {
  let passed = 0;
  let failed = 0;
  const createdEmails: string[] = [];
  const createdInviteIds: string[] = [];
  const origSettings = await getRegistrationSettings();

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

  console.log('=== Thittam PM Secure Signup & Registration Suite ===');

  await test('Email normalization handles case/trim, rejects Cyrillic homoglyphs, enforces +alias policy', () => {
    const ok = normalizeAndValidateEmail('  Alice+work@Example.COM  ', { allowPlusAlias: true });
    assert.equal(ok.valid, true);
    assert.equal(ok.email, 'alice+work@example.com');
    assert.equal(ok.canonicalEmail, 'alice@example.com');
    assert.equal(ok.hasPlusAlias, true);

    const blockedAlias = normalizeAndValidateEmail('alice+tag@example.com', { allowPlusAlias: false });
    assert.equal(blockedAlias.valid, false);

    // Cyrillic 'а' (U+0430) homoglyph spoofing attempt
    const homoglyph = normalizeAndValidateEmail('аdmin@example.com', { allowPlusAlias: true });
    assert.equal(homoglyph.valid, false);
  });

  await test('Allowlist blocks spoofed domains and respects canonical +alias matching', () => {
    const allowed = normalizeAndValidateEmail('User+tag@ACME.ORG', { allowPlusAlias: true });
    assert.equal(isEmailAllowedByAllowlist(allowed, ['acme.org'], []), true);
    assert.equal(isEmailAllowedByAllowlist(allowed, [], ['user@acme.org']), true);

    const evil = normalizeAndValidateEmail('user@acme.org.evil.com', { allowPlusAlias: true });
    assert.equal(isEmailAllowedByAllowlist(evil, ['acme.org'], ['user@acme.org']), false);
  });

  await test('Disposable email domains are blocked', () => {
    assert.equal(isDisposableEmail('mailinator.com'), true);
    assert.equal(isDisposableEmail('custom-burn.test', ['custom-burn.test']), true);
    assert.equal(isDisposableEmail('acme.org'), false);
  });

  await test('Password policy enforces >=12 chars, no composition theater, rejects weak common strings', () => {
    assert.equal(validateSignupPassword('shortpass1!').isValid, false);
    assert.equal(validateSignupPassword('password1234').isValid, false);
    // Pure lowercase passphrase ≥12 chars passes (no composition theater)
    assert.equal(validateSignupPassword('correct horse battery staple').isValid, true);
    assert.ok(validateSignupPassword('correct horse battery staple').score >= 3);
  });

  await test('CSPRNG 256-bit one-time tokens store only SHA-256 hash and detect tampering', () => {
    const t = createOneTimeToken();
    assert.ok(t.rawToken.length >= 43); // >= 256 bits base64url
    assert.equal(t.tokenHash.length, 64);
    assert.equal(compareTokenHashes(t.tokenHash, hashToken(t.rawToken)), true);
    assert.equal(compareTokenHashes(t.tokenHash, hashToken(t.rawToken + 'x')), false);
  });

  await test('Mass-assignment guard strips role, isAdmin, and workspace fields', () => {
    const filtered = pickAllowlistedFields(
      { name: 'Eve', email: 'e@x.com', role: 'ADMIN', isAdmin: true, workspace: 'root' },
      ['name', 'email']
    );
    assert.deepEqual(filtered, { name: 'Eve', email: 'e@x.com' });
  });

  await test('Local-only AES-256-GCM vault round-trips cleanly and rejects wrong passphrase', async () => {
    const now = new Date().toISOString();
    const blob = await encryptLocalProfile(
      { name: 'Offline User', email: 'offline@local.test', createdAt: now, termsAcceptedAt: now, privacyAcceptedAt: now },
      'correct horse battery staple'
    );
    const decrypted = await decryptLocalProfile(blob, 'correct horse battery staple');
    assert.equal(decrypted.email, 'offline@local.test');
    let failedDecrypt = false;
    try {
      await decryptLocalProfile(blob, 'wrong passphrase entirely');
    } catch {
      failedDecrypt = true;
    }
    assert.equal(failedDecrypt, true);
  });

  await test('All backend adapters expose register, verifyEmail, consumeInvite, resendVerification', () => {
    for (const kind of ['prisma', 'sqlite', 'postgresql', 'mysql', 'supabase', 'firebase', 'custom-rest', 'custom-graphql']) {
      const adapter = getRegistrationAdapter(kind);
      assert.equal(typeof adapter.register, 'function');
      assert.equal(typeof adapter.verifyEmail, 'function');
      assert.equal(typeof adapter.consumeInvite, 'function');
      assert.equal(typeof adapter.resendVerification, 'function');
    }
  });

  const adapter = new PrismaRegistrationAdapter('sqlite');
  const suffix = crypto.randomBytes(4).toString('hex');

  await test('Mode: invite-only rejects missing token, allows single-use valid invite, rejects replay & expiry', async () => {
    await updateRegistrationSettings({ registrationMode: 'invite-only', allowlistDomains: [], allowlistEmails: [] });

    const blocked = await adapter.register({
      name: 'No Invite',
      email: `noinv-${suffix}@acme.test`,
      password: 'a very strong passphrase indeed',
      termsAccepted: true,
      privacyAccepted: true,
    });
    assert.equal(blocked.httpStatus, 403);

    const invEmail = `inv-${suffix}@acme.test`;
    createdEmails.push(invEmail);
    const { rawToken, tokenHash, expiresAt } = createOneTimeToken();
    const inv = await prisma.inviteToken.create({
      data: { tokenHash, email: invEmail, role: 'EMPLOYEE', createdById: 'test-admin', expiresAt },
    });
    createdInviteIds.push(inv.id);

    const first = await adapter.consumeInvite({
      rawToken,
      name: 'Invited User',
      password: 'a very strong passphrase indeed',
      termsAccepted: true,
      privacyAccepted: true,
    });
    assert.equal(first.ok, true);
    assert.equal(first.httpStatus, 201);

    // Replay must fail
    const replay = await adapter.consumeInvite({
      rawToken,
      name: 'Invited User Replay',
      password: 'a very strong passphrase indeed',
      termsAccepted: true,
      privacyAccepted: true,
    });
    assert.equal(replay.ok, false);
    assert.equal(replay.httpStatus, 400);

    // Expired token must fail
    const exp = createOneTimeToken();
    const expInv = await prisma.inviteToken.create({
      data: {
        tokenHash: exp.tokenHash,
        email: `exp-${suffix}@acme.test`,
        role: 'VIEWER',
        createdById: 'test-admin',
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    createdInviteIds.push(expInv.id);
    const expRes = await adapter.consumeInvite({
      rawToken: exp.rawToken,
      name: 'Expired User',
      password: 'a very strong passphrase indeed',
      termsAccepted: true,
      privacyAccepted: true,
    });
    assert.equal(expRes.ok, false);
  });

  await test('Mode: allowlist accepts approved domain and rejects outsiders', async () => {
    await updateRegistrationSettings({ registrationMode: 'allowlist', allowlistDomains: ['allowed.test'], allowlistEmails: [] });
    const denied = await adapter.register({
      name: 'Outsider',
      email: `out-${suffix}@other.test`,
      password: 'a very strong passphrase indeed',
      termsAccepted: true,
      privacyAccepted: true,
    });
    assert.equal(denied.httpStatus, 403);

    const okEmail = `ok-${suffix}@allowed.test`;
    createdEmails.push(okEmail);
    const accepted = await adapter.register({
      name: 'Allowed User',
      email: okEmail,
      password: 'a very strong passphrase indeed',
      termsAccepted: true,
      privacyAccepted: true,
    });
    assert.equal(accepted.httpStatus, 202);
  });

  await test('Mode: open w/ manual approval, enumeration parity, duplicate race safety & lowest role', async () => {
    await updateRegistrationSettings({ registrationMode: 'open', requireManualApproval: true });
    const openEmail = `open-${suffix}@public.test`;
    createdEmails.push(openEmail);

    const [r1, r2] = await Promise.all([
      adapter.register({ name: 'Race A', email: openEmail, password: 'a very strong passphrase indeed', termsAccepted: true, privacyAccepted: true }),
      adapter.register({ name: 'Race B', email: openEmail, password: 'a very strong passphrase indeed', termsAccepted: true, privacyAccepted: true }),
    ]);
    assert.equal(r1.httpStatus, 202);
    assert.equal(r2.httpStatus, 202);
    assert.equal(r1.message, r2.message); // Anti-enumeration parity

    const created = await prisma.user.findUnique({ where: { email: openEmail } });
    assert.ok(created);
    assert.equal(created.role, 'VIEWER'); // Lowest role enforced
    assert.equal(created.emailVerified, false);
    assert.equal(created.approvalStatus, 'PENDING');
    assert.ok(created.termsAcceptedAt);
    assert.ok(created.privacyAcceptedAt);
  });

  await test('Auth audit hash chain is intact & hash helper detects edits', async () => {
    const chain = await verifyAuthAuditChain();
    assert.equal(chain.intact, true);
    const h1 = computeAuditHash({ seq: 1, action: 'a', actorEmail: 'x@y.com', targetEmail: null, ipAddress: null, meta: null, prevHash: '0'.repeat(64) });
    const h2 = computeAuditHash({ seq: 1, action: 'b', actorEmail: 'x@y.com', targetEmail: null, ipAddress: null, meta: null, prevHash: '0'.repeat(64) });
    assert.notEqual(h1, h2);
  });

  // Restore settings & clean up synthetic test records
  await updateRegistrationSettings(origSettings);
  if (createdEmails.length > 0) {
    await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
  }
  if (createdInviteIds.length > 0) {
    await prisma.inviteToken.deleteMany({ where: { id: { in: createdInviteIds } } });
  }
  await prisma.$disconnect();

  console.log(`\nREGISTRATION SUITE SUMMARY: ${passed} / ${passed + failed} passed (${failed} failures)`);
  if (failed > 0) process.exit(1);
}

main();
