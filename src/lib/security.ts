import crypto from 'crypto';
import { cookies } from 'next/headers';
import { env } from './env';

// Top common passwords list (expanded enterprise blocklist)
const COMMON_PASSWORDS = new Set([
  '123456', 'password', '123456789', '12345678', '12345', '1234567', '1234', 'qwerty',
  '1234567890', '111111', '123123', 'admin', 'password1', 'password123', 'thittam123',
  'letmein', 'welcome', 'welcome123', 'monkey', 'football', 'dragon', 'master',
  'access', 'shadow', 'superman', 'michael', 'baseball', 'harley', 'jordan', 'iloveyou',
  'sunshine', 'changeme', 'changeme123', 'qwerty123', 'trustno1', 'passw0rd',
]);

/**
 * Validates minimum password policy:
 * - Must be a non-empty string
 * - Minimum length >= 10, max length <= 128 (bcrypt safety)
 * - Rejects top common passwords
 */
export function validatePasswordStrength(password: unknown): { isValid: boolean; error?: string } {
  if (typeof password !== 'string') {
    return { isValid: false, error: 'Password must be a valid text string.' };
  }
  if (password.length < 10) {
    return { isValid: false, error: 'Password must be at least 10 characters long.' };
  }
  if (password.length > 128) {
    return { isValid: false, error: 'Password must not exceed 128 characters.' };
  }

  const normalized = password.trim().toLowerCase();
  if (COMMON_PASSWORDS.has(normalized)) {
    return { isValid: false, error: 'This password is too common and easily guessed. Please choose a stronger password.' };
  }

  return { isValid: true };
}

/**
 * Cryptographically random token generator (256 bits entropy)
 */
export function generateCryptographicToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generates a strong temporary password for newly provisioned user accounts.
 * Never hardcoded — always cryptographically unique per account.
 */
export function generateTemporaryPassword(): string {
  return `Th!${crypto.randomBytes(9).toString('base64url')}9`;
}

/**
 * Standard OWASP security headers object including Content-Security-Policy
 */
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-XSS-Protection': '1; mode=block',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-API-Version': '1',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'self'; form-action 'self';",
};

/**
 * CSRF Header & Cookie constants
 */
export const CSRF_COOKIE_NAME = process.env.NODE_ENV === 'production' ? '__Host-csrf_token' : 'csrf_token';
export const CSRF_HEADER_NAME = 'x-csrf-token';

/**
 * Constant-time string comparison safe against differing lengths (prevents RangeError).
 */
export function safeTokenEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Validates double-submit CSRF token header against CSRF cookie.
 */
export function verifyCsrfToken(req: Request, explicitCookieToken?: string | null): boolean {
  const headerToken = req.headers.get(CSRF_HEADER_NAME);
  let cookieToken = explicitCookieToken ?? null;
  if (cookieToken === null) {
    try {
      const cookieStore = cookies();
      cookieToken = cookieStore.get(CSRF_COOKIE_NAME)?.value ?? null;
    } catch {
      return false;
    }
  }
  return safeTokenEqual(headerToken, cookieToken);
}

/**
 * Verifies Origin/Referer header matches allowed origins or same host for state-changing requests.
 */
export function verifyRequestOrigin(req: Request, allowedOrigins: string[] = env.allowedOrigins): boolean {
  const origin = req.headers.get('origin');
  if (!origin) {
    // Same-origin non-CORS or server-side requests omit Origin
    return true;
  }
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  try {
    const parsedOrigin = new URL(origin);
    if (host && parsedOrigin.host === host) {
      return true;
    }
  } catch {
    return false;
  }
  return allowedOrigins.includes(origin);
}

/**
 * Safe JSON.parse wrapper that never throws on malformed DB metadata.
 */
export function safeJsonParse<T = unknown>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Sanitizes filenames for Content-Disposition headers to prevent header injection.
 */
export function sanitizeDownloadFilename(name: string): string {
  return (name || 'download')
    .replace(/[\r\n"\\\/]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_')
    .slice(0, 180) || 'download';
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) on CSV export values.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const trimmed = str.replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

/**
 * Basic strict email format validation.
 */
export function isValidEmail(email: unknown): boolean {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}
