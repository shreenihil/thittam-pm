import crypto from 'crypto';
import { safeTokenEqual } from '@/lib/security';

export const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MIN_SIGNUP_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

export const DEFAULT_DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'guerrillamail.com',
  '10minutemail.com',
  'tempmail.com',
  'throwaway.email',
  'yopmail.com',
  'sharklasers.com',
  'trashmail.com',
  'getnada.com',
  'temp-mail.org',
  'fakeinbox.com',
  'dispostable.com',
]);

const COMMON_WEAK_PASSWORDS = new Set([
  'password1234',
  'password12345',
  '123456789012',
  'qwertyuiopas',
  'thittam12345',
  'letmein12345',
  'admin1234567',
  'welcome12345',
  'changeme1234',
  'iloveyou1234',
]);

export interface NormalizedEmailResult {
  valid: boolean;
  email: string;
  canonicalEmail: string;
  domain: string;
  hasPlusAlias: boolean;
  error?: string;
}

/**
 * Strictly normalizes and validates an email address:
 * - trims and lowercases
 * - rejects non-ASCII characters (blocks IDN/Cyrillic/Greek homoglyph spoofing)
 * - rejects control chars, zero-width chars, and malformed syntax
 * - applies +alias policy
 */
export function normalizeAndValidateEmail(
  raw: unknown,
  options: { allowPlusAlias?: boolean } = {}
): NormalizedEmailResult {
  const allowPlusAlias = options.allowPlusAlias !== false;
  if (typeof raw !== 'string') {
    return { valid: false, email: '', canonicalEmail: '', domain: '', hasPlusAlias: false, error: 'Email must be a string' };
  }

  const trimmed = raw.trim();
  if (trimmed.length < 5 || trimmed.length > 254) {
    return { valid: false, email: '', canonicalEmail: '', domain: '', hasPlusAlias: false, error: 'Invalid email address' };
  }

  // Reject non-ASCII (homoglyphs), zero-width chars, and control characters
  if (/[^\x21-\x7E]/.test(trimmed)) {
    return { valid: false, email: '', canonicalEmail: '', domain: '', hasPlusAlias: false, error: 'Email contains disallowed characters' };
  }

  const lower = trimmed.toLowerCase();
  const parts = lower.split('@');
  if (parts.length !== 2) {
    return { valid: false, email: '', canonicalEmail: '', domain: '', hasPlusAlias: false, error: 'Invalid email address' };
  }

  const [local, domain] = parts;
  if (!local || !domain || local.length > 64 || domain.includes('..') || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
    return { valid: false, email: '', canonicalEmail: '', domain: '', hasPlusAlias: false, error: 'Invalid email address' };
  }
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return { valid: false, email: '', canonicalEmail: '', domain: '', hasPlusAlias: false, error: 'Invalid email address' };
  }

  const hasPlusAlias = local.includes('+');
  if (hasPlusAlias && !allowPlusAlias) {
    return { valid: false, email: '', canonicalEmail: '', domain: '', hasPlusAlias: true, error: 'Email plus-aliases are not allowed by policy' };
  }

  const baseLocal = hasPlusAlias ? local.split('+')[0] : local;
  if (!baseLocal) {
    return { valid: false, email: '', canonicalEmail: '', domain: '', hasPlusAlias, error: 'Invalid email address' };
  }

  return {
    valid: true,
    email: lower,
    canonicalEmail: `${baseLocal}@${domain}`,
    domain,
    hasPlusAlias,
  };
}

export function isDisposableEmail(domain: string, extraBlocklist: string[] = []): boolean {
  const lower = domain.trim().toLowerCase();
  if (DEFAULT_DISPOSABLE_DOMAINS.has(lower)) return true;
  return extraBlocklist.some((d) => d.trim().toLowerCase() === lower);
}

/**
 * Checks whether a normalized email matches allowlisted domains or exact addresses.
 * Matches against both the normalized address and canonical (alias-stripped) address
 * to prevent +alias bypasses of exact blocks/checks.
 */
export function isEmailAllowedByAllowlist(
  normalized: NormalizedEmailResult,
  allowedDomains: string[],
  allowedEmails: string[]
): boolean {
  if (!normalized.valid) return false;
  const domSet = new Set(allowedDomains.map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean));
  const emailSet = new Set(allowedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));

  if (domSet.has(normalized.domain)) return true;
  if (emailSet.has(normalized.email)) return true;
  if (emailSet.has(normalized.canonicalEmail)) return true;
  return false;
}

/**
 * Password validation: ≥12 characters, no forced composition theater, strength score 0-4.
 */
export function validateSignupPassword(password: unknown): {
  isValid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  error?: string;
} {
  if (typeof password !== 'string') {
    return { isValid: false, score: 0, label: 'Invalid', error: 'Password must be a text string.' };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { isValid: false, score: 0, label: 'Too long', error: `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.` };
  }
  if (password.length < MIN_SIGNUP_PASSWORD_LENGTH) {
    return {
      isValid: false,
      score: password.length >= 8 ? 1 : 0,
      label: 'Too short',
      error: `Password must be at least ${MIN_SIGNUP_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (COMMON_WEAK_PASSWORDS.has(password.trim().toLowerCase())) {
    return { isValid: false, score: 1, label: 'Weak', error: 'Password is too common. Choose a more unique passphrase.' };
  }

  let score = 2;
  if (password.length >= 16) score += 1;
  const uniqueChars = new Set(password).size;
  if (uniqueChars >= 10 || password.includes(' ')) score += 1;
  const bounded = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
  const labels = ['Too weak', 'Weak', 'Fair', 'Strong', 'Very strong'];

  return { isValid: true, score: bounded, label: labels[bounded] };
}

/**
 * Optional HaveIBeenPwned k-anonymity range check (disabled by default via ENABLE_HIBP_CHECK=true).
 * Only sends the first 5 hex chars of SHA-1; never sends the password or full hash.
 */
export async function isPasswordBreachedHibp(password: string): Promise<boolean> {
  if (process.env.ENABLE_HIBP_CHECK !== 'true') return false;
  try {
    const sha1 = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      signal: controller.signal,
      headers: { 'Add-Padding': 'true' },
    });
    clearTimeout(timer);
    if (!res.ok) return false; // Fail open on transient HIBP outage
    const body = await res.text();
    return body.split('\n').some((line) => line.trim().split(':')[0] === suffix);
  } catch {
    return false;
  }
}

/**
 * Generates a CSPRNG 256-bit token and its SHA-256 hex digest.
 * Only `tokenHash` is persisted in the database; `rawToken` is emailed once.
 */
export function createOneTimeToken(): { rawToken: string; tokenHash: string; expiresAt: Date } {
  const rawToken = crypto.randomBytes(32).toString('base64url'); // 256 bits entropy
  return {
    rawToken,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
  };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function compareTokenHashes(hashA: string | null | undefined, hashB: string | null | undefined): boolean {
  return safeTokenEqual(hashA, hashB);
}

/**
 * Optional CAPTCHA verification (Turnstile / hCaptcha). Off by default unless env keys are set.
 */
export async function verifyCaptchaToken(token: unknown, remoteIp?: string): Promise<boolean> {
  const provider = (process.env.CAPTCHA_PROVIDER || '').toLowerCase();
  const secret = process.env.CAPTCHA_SECRET_KEY || '';
  if (!provider || !secret) return true;
  if (typeof token !== 'string' || !token.trim()) return false;

  const endpoint =
    provider === 'hcaptcha'
      ? 'https://hcaptcha.com/siteverify'
      : 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

  try {
    const form = new URLSearchParams({ secret, response: token.trim() });
    if (remoteIp) form.set('remoteip', remoteIp);
    const res = await fetch(endpoint, { method: 'POST', body: form });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

/**
 * Mass-assignment guard: returns a new object with only explicitly allowlisted keys.
 */
export function pickAllowlistedFields<T extends Record<string, unknown>>(
  input: unknown,
  allowedKeys: readonly string[]
): Partial<T> {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out as Partial<T>;
  const record = input as Record<string, unknown>;
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      out[key] = record[key];
    }
  }
  return out as Partial<T>;
}

/**
 * Enforces a minimum response duration to reduce timing side-channels in anti-enumeration endpoints.
 */
export async function ensureMinResponseTime(startedAtMs: number, minMs = 200): Promise<void> {
  const elapsed = Date.now() - startedAtMs;
  if (elapsed < minMs) {
    await new Promise((resolve) => setTimeout(resolve, minMs - elapsed));
  }
}
