import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  getSafeStorageItem,
  setSafeStorageItem,
  isImeComposing,
  safeClone,
  formatLocalDate,
  formatLocalNumber,
  formatLocalCurrency,
  formatRelativeTime,
  detectBrowserCapabilities,
} from '../src/lib/compat';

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

console.log('=== Thittam PM Universal Compatibility Suite ===');

test('Safe storage falls back cleanly to memory when Web Storage is absent', () => {
  const res = setSafeStorageItem('compat_key', 'compat_val', 'local');
  assert.equal(res.usingFallback, true);
  assert.equal(getSafeStorageItem('compat_key', 'local').value, 'compat_val');
});

test('IME composition guard prevents premature Enter submission', () => {
  assert.equal(isImeComposing({ isComposing: true }), true);
  assert.equal(isImeComposing({ nativeEvent: { isComposing: true } }), true);
  assert.equal(isImeComposing({ keyCode: 229 }), true);
  assert.equal(isImeComposing({ isComposing: false, keyCode: 13 }), false);
});

test('safeClone deep-clones objects without reference sharing', () => {
  const orig = { a: 1, nested: { b: [2, 3] } };
  const copy = safeClone(orig);
  copy.nested.b.push(4);
  assert.deepEqual(orig.nested.b, [2, 3]);
});

test('Intl formatters handle dates, numbers, currencies, and relative time', () => {
  assert.ok(formatLocalDate('2026-12-23T10:00:00Z', 'en-US').length > 0);
  assert.ok(formatLocalNumber(123456, 'en-US').includes(','));
  assert.ok(formatLocalCurrency(5000, 'USD', 'en-US').includes('$'));
  assert.ok(formatRelativeTime(Date.now() + 3600 * 1000, 'en-US').length > 0);
});

test('SSR detectBrowserCapabilities returns safe boolean flags', () => {
  const caps = detectBrowserCapabilities();
  assert.equal(typeof caps.structuredClone, 'boolean');
  assert.equal(typeof caps.reducedMotion, 'boolean');
});

test('PWA manifest, SVG icons, and service worker exist and never cache /api/', () => {
  const manifest = JSON.parse(fs.readFileSync('public/manifest.json', 'utf8'));
  assert.equal(manifest.icons.length >= 2, true);
  assert.equal(fs.existsSync('public/icon-192.svg'), true);
  assert.equal(fs.existsSync('public/icon-512.svg'), true);
  const sw = fs.readFileSync('public/sw.js', 'utf8');
  assert.ok(sw.includes("'/api/'"));
  assert.ok(sw.includes('SKIP_WAITING'));
});

test('browserslist & CSS compatibility media rules are configured', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.ok(Array.isArray(pkg.browserslist) && pkg.browserslist.length > 0);
  const css = fs.readFileSync('src/app/globals.css', 'utf8');
  for (const rule of ['100dvh', 'safe-area-inset-top', 'prefers-reduced-motion', 'forced-colors', 'prefers-contrast', 'horizontal-viewport-segments', '@media print', 'font-size: 16px']) {
    assert.ok(css.includes(rule), `Missing CSS rule: ${rule}`);
  }
});

console.log(`\nCOMPAT SUITE SUMMARY: ${passed} / ${passed + failed} passed (${failed} failures)`);
if (failed > 0) process.exit(1);
