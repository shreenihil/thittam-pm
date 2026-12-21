import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  validatePasswordStrength,
  safeTokenEqual,
  verifyRequestOrigin,
  safeJsonParse,
  sanitizeDownloadFilename,
  sanitizeCsvCell,
  isValidEmail,
  generateTemporaryPassword,
} from '../src/lib/security';
import { SAFE_USER_SELECT, sanitizeUser } from '../src/lib/safeUser';
import { validateUpload, resolveSafeLocalPath, isInlineSafeMime, generateStorageKey } from '../src/lib/storage';
import { checkRateLimit, resetRateLimitStoreForTests } from '../src/lib/rateLimit';
import { getAllFeatureFlags, isFeatureEnabled } from '../src/lib/featureFlags';
import { resolveLocale, t } from '../src/lib/i18n';
import { redactSensitive } from '../src/lib/logger';
import {
  canApproveProject,
  canDeleteProject,
  canManageTask,
  canViewActivityLog,
  canViewWorkload,
  canTriageSupportRequest,
  canManageUsers,
} from '../src/lib/permissions';
import type { UserSession } from '../src/lib/types';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`❌ FAIL: ${name} -> ${err?.message}`);
    failed++;
  }
}

function makeUser(role: UserSession['role'], departmentId: string | null = 'dept-a', teamId: string | null = 'team-1'): UserSession {
  return {
    id: `user-${role.toLowerCase()}`,
    email: `${role.toLowerCase()}@thittam.local`,
    name: `Test ${role}`,
    role,
    designation: role,
    departmentId,
    departmentName: departmentId,
    teamId,
    teamName: teamId,
    mustResetPassword: false,
    weeklyCapacityHours: 40,
  };
}

console.log('=== Thittam PM Enterprise Security & RBAC Suite ===');

// 1. Safe user projection & zero passwordHash leakage
test('SAFE_USER_SELECT excludes passwordHash, failedLoginAttempts, lockoutUntil', () => {
  assert.equal('passwordHash' in SAFE_USER_SELECT, false);
  assert.equal('failedLoginAttempts' in SAFE_USER_SELECT, false);
  assert.equal('lockoutUntil' in SAFE_USER_SELECT, false);
  assert.equal(SAFE_USER_SELECT.email, true);
});

test('sanitizeUser strips sensitive auth fields', () => {
  const dirty = { id: '1', email: 'a@b.com', passwordHash: 'secret', failedLoginAttempts: 3, lockoutUntil: new Date() };
  const clean = sanitizeUser(dirty)!;
  assert.equal('passwordHash' in clean, false);
  assert.equal('failedLoginAttempts' in clean, false);
  assert.equal('lockoutUntil' in clean, false);
  assert.equal(clean.email, 'a@b.com');
});

// 2. Password policy & temp password generator
test('validatePasswordStrength rejects short, non-string, and common passwords', () => {
  assert.equal(validatePasswordStrength(null).isValid, false);
  assert.equal(validatePasswordStrength(1234567890).isValid, false);
  assert.equal(validatePasswordStrength('short').isValid, false);
  assert.equal(validatePasswordStrength('thittam123').isValid, false);
  assert.equal(validatePasswordStrength('password123').isValid, false);
  assert.equal(validatePasswordStrength('x'.repeat(129)).isValid, false);
  assert.equal(validatePasswordStrength('Sup3r!Strong#Passphrase').isValid, true);
});

test('generateTemporaryPassword produces unique strong passwords', () => {
  const p1 = generateTemporaryPassword();
  const p2 = generateTemporaryPassword();
  assert.notEqual(p1, p2);
  assert.equal(validatePasswordStrength(p1).isValid, true);
  assert.equal(validatePasswordStrength(p2).isValid, true);
});

// 3. Constant-time CSRF / token comparison (no RangeError on differing lengths)
test('safeTokenEqual handles matching, mismatching, and differing lengths safely', () => {
  assert.equal(safeTokenEqual('abcdef', 'abcdef'), true);
  assert.equal(safeTokenEqual('abcdef', 'abcdeg'), false);
  assert.equal(safeTokenEqual('short', 'much-longer-token'), false);
  assert.equal(safeTokenEqual(null, 'abc'), false);
  assert.equal(safeTokenEqual('', ''), false);
});

// 4. Origin verification allowlist
test('verifyRequestOrigin enforces same-host and explicit allowlist', () => {
  const sameHost = new Request('http://localhost:3000/api/tasks', {
    headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
  });
  assert.equal(verifyRequestOrigin(sameHost, ['https://app.example.com']), true);

  const evilOrigin = new Request('http://localhost:3000/api/tasks', {
    headers: { host: 'localhost:3000', origin: 'https://evil.example.com' },
  });
  assert.equal(verifyRequestOrigin(evilOrigin, ['https://app.example.com']), false);

  const allowedOrigin = new Request('http://localhost:3000/api/tasks', {
    headers: { host: 'localhost:3000', origin: 'https://app.example.com' },
  });
  assert.equal(verifyRequestOrigin(allowedOrigin, ['https://app.example.com']), true);
});

// 5. Input / output sanitization
test('safeJsonParse never throws on malformed input', () => {
  assert.deepEqual(safeJsonParse('{"ok":true}', {}), { ok: true });
  assert.deepEqual(safeJsonParse('{broken', { fallback: true }), { fallback: true });
  assert.deepEqual(safeJsonParse(null, []), []);
});

test('sanitizeDownloadFilename prevents header injection', () => {
  const nasty = 'report\r\nSet-Cookie: evil=1"../../etc/passwd';
  const cleaned = sanitizeDownloadFilename(nasty);
  assert.equal(cleaned.includes('\r'), false);
  assert.equal(cleaned.includes('\n'), false);
  assert.equal(cleaned.includes('"'), false);
  assert.equal(cleaned.includes('/'), false);
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), '\'=CMD("calc")');
  assert.equal(sanitizeCsvCell('+1+1'), '\'+1+1');
  assert.equal(sanitizeCsvCell('@SUM(A1)'), '\'@SUM(A1)');
  assert.equal(sanitizeCsvCell('Normal text'), 'Normal text');
});

test('isValidEmail enforces basic format', () => {
  assert.equal(isValidEmail('user@company.com'), true);
  assert.equal(isValidEmail('bad-email'), false);
  assert.equal(isValidEmail('a@b'), false);
  assert.equal(isValidEmail(null), false);
});

// 6. Storage validation & path traversal guard
test('validateUpload allows safe docs/images and blocks HTML/SVG/EXE/oversized files', () => {
  assert.equal(validateUpload('spec.pdf', 'application/pdf', 1024).valid, true);
  assert.equal(validateUpload('photo.png', 'image/png', 2048).valid, true);
  assert.equal(validateUpload('xss.svg', 'image/svg+xml', 100).valid, false);
  assert.equal(validateUpload('evil.html', 'text/html', 100).valid, false);
  assert.equal(validateUpload('payload.exe', 'application/octet-stream', 100).valid, false);
  assert.equal(validateUpload('empty.pdf', 'application/pdf', 0).valid, false);
  assert.equal(validateUpload('huge.pdf', 'application/pdf', 100 * 1024 * 1024).valid, false);
});

test('resolveSafeLocalPath blocks traversal and absolute paths', () => {
  assert.equal(resolveSafeLocalPath('../../etc/passwd'), null);
  assert.equal(resolveSafeLocalPath('/etc/passwd'), null);
  assert.equal(resolveSafeLocalPath('bad\0file.pdf'), null);
  const ok = resolveSafeLocalPath(generateStorageKey('.pdf'));
  assert.ok(ok && ok.endsWith('.pdf'));
});

test('isInlineSafeMime allows only safe images & PDFs inline', () => {
  assert.equal(isInlineSafeMime('image/png'), true);
  assert.equal(isInlineSafeMime('application/pdf'), true);
  assert.equal(isInlineSafeMime('text/html'), false);
  assert.equal(isInlineSafeMime('image/svg+xml'), false);
  assert.equal(isInlineSafeMime('application/zip'), false);
});

// 7. Rate limiter
test('checkRateLimit enforces limit and resets per key', () => {
  resetRateLimitStoreForTests();
  assert.equal(checkRateLimit('test:ip1', 2, 1000).isAllowed, true);
  assert.equal(checkRateLimit('test:ip1', 2, 1000).isAllowed, true);
  assert.equal(checkRateLimit('test:ip1', 2, 1000).isAllowed, false);
  assert.equal(checkRateLimit('test:ip2', 2, 1000).isAllowed, true);
  resetRateLimitStoreForTests();
});

// 8. RBAC & Department isolation matrix
test('RBAC isolates HOD to own department and denies cross-department actions', () => {
  const hodA = makeUser('HOD', 'dept-a');
  const admin = makeUser('ADMIN', 'dept-mgmt');
  const empA = makeUser('EMPLOYEE', 'dept-a');
  const hr = makeUser('HR', 'dept-mgmt');
  const viewer = makeUser('VIEWER', null);
  const client = makeUser('CLIENT', null);
  const contractor = makeUser('CONTRACTOR', null);

  assert.equal(canApproveProject(admin, 'dept-b'), true);
  assert.equal(canApproveProject(hodA, 'dept-a'), true);
  assert.equal(canApproveProject(hodA, 'dept-b'), false);
  assert.equal(canApproveProject(hr, 'dept-a'), false);
  assert.equal(canDeleteProject(hodA, 'dept-b'), false);
  assert.equal(canManageUsers(hodA, 'dept-b'), false);
  assert.equal(canManageTask(empA, 'dept-a', false), false);
  assert.equal(canManageTask(empA, 'dept-a', true), true);
  assert.equal(canViewActivityLog(admin), true);
  assert.equal(canViewActivityLog(hodA), true);
  assert.equal(canViewActivityLog(hr), false);
  assert.equal(canViewActivityLog(viewer), false);
  assert.equal(canViewWorkload(client), false);
  assert.equal(canViewWorkload(contractor), false);
  assert.equal(canTriageSupportRequest(hodA, 'dept-b'), false);
  assert.equal(canTriageSupportRequest(hodA, 'dept-a'), true);
});

// 9. Logger redaction, feature flags & i18n
test('redactSensitive masks passwords, tokens, and cookies', () => {
  const redacted = redactSensitive({
    email: 'a@b.com',
    passwordHash: 'hash',
    nested: { cookie: 'sid=123', csrfToken: 'abc', ok: true },
  }) as Record<string, any>;
  assert.equal(redacted.email, 'a@b.com');
  assert.equal(redacted.passwordHash, '[REDACTED]');
  assert.equal(redacted.nested.cookie, '[REDACTED]');
  assert.equal(redacted.nested.csrfToken, '[REDACTED]');
  assert.equal(redacted.nested.ok, true);
});

test('feature flags and i18n resolve cleanly', () => {
  const flags = getAllFeatureFlags();
  assert.equal(typeof flags.gdpr_tools, 'boolean');
  assert.equal(isFeatureEnabled('gdpr_tools'), flags.gdpr_tools);
  assert.equal(resolveLocale('ta-IN,ta;q=0.9,en;q=0.8'), 'ta');
  assert.equal(resolveLocale('en-US,en;q=0.9'), 'en');
  assert.equal(t('nav.dashboard', 'en'), 'Dashboard');
  assert.ok(t('nav.dashboard', 'ta').length > 0);
});

// 10. Static source check: zero unsafe user relation `include: true` in src/app/api/
test('No unsafe user-relation include: true leaks remain in src/app/api/', () => {
  const apiDir = path.resolve('src/app/api');
  const pattern = /(targetUser|requestedBy|employee|delegator|delegate|assignee|author|uploadedBy|user|pointOfContact|createdBy)\s*:\s*true/;
  const offenders: string[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ts')) {
        const content = fs.readFileSync(full, 'utf8');
        if (pattern.test(content)) {
          offenders.push(path.relative(process.cwd(), full));
        }
      }
    }
  }
  walk(apiDir);
  assert.deepEqual(offenders, [], `Found potential passwordHash leak in: ${offenders.join(', ')}`);
});

console.log(`\n====================================================`);
console.log(`SECURITY SUITE SUMMARY: ${passed} / ${passed + failed} tests passed (${failed} failures)`);
console.log(`====================================================`);
if (failed > 0) process.exit(1);
