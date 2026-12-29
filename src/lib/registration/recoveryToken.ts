/**
 * Recovery Token & HKDF Key Separation Module (browser + Node 20+ WebCrypto).
 * - CSPRNG >= 256 bits encoded in human-friendly Crockford Base32 groups.
 * - Includes a 2-character mod-32 checksum suffix so typos are caught instantly.
 * - HKDF-SHA256 derives two cryptographically independent outputs:
 *     (1) serverVerifier  ("thittam-recovery-server-verifier-v1") — hashed with per-user salt before DB storage.
 *     (2) vaultWrapKey    ("thittam-recovery-vault-wrap-v1")      — stays on device only; server never receives it.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford Base32 (no I, L, O, U confusion)
const PAYLOAD_CHARS = 52; // 52 * 5 = 260 bits entropy (>= 256 bits)
const CHECKSUM_CHARS = 2;

const HKDF_INFO_VERIFIER = 'thittam-recovery-server-verifier-v1';
const HKDF_INFO_VAULT_WRAP = 'thittam-recovery-vault-wrap-v1';

// Bundled plain-English wordlist for memorable offline passphrase suggestions
const PASSPHRASE_WORDS = [
  'river', 'cedar', 'lantern', 'harbor', 'meadow', 'pebble', 'window', 'compass',
  'kettle', 'timber', 'sparrow', 'anchor', 'bridge', 'canyon', 'garden', 'silver',
  'breeze', 'basket', 'candle', 'clover', 'copper', 'feather', 'forest', 'glacier',
  'island', 'jasmine', 'maple', 'morning', 'olive', 'orange', 'paper', 'pillow',
  'planet', 'pocket', 'quartz', 'ribbon', 'saddle', 'shadow', 'shell', 'socket',
  'spring', 'stone', 'summer', 'sunset', 'table', 'ticket', 'tulip', 'valley',
  'violet', 'walnut', 'winter', 'wooden', 'yellow', 'zenith', 'acorn', 'butter',
  'cactus', 'carpet', 'cherry', 'cloud', 'cotton', 'daisy', 'eagle', 'ember',
];

function computeChecksum(payload: string): string {
  let sum1 = 0;
  let sum2 = 0;
  for (let i = 0; i < payload.length; i++) {
    const idx = ALPHABET.indexOf(payload[i]);
    const val = idx >= 0 ? idx : 0;
    sum1 = (sum1 + val * (i + 1)) % 32;
    sum2 = (sum2 + sum1 + val) % 32;
  }
  return ALPHABET[sum1] + ALPHABET[sum2];
}

export function formatRecoveryToken(rawChars: string): string {
  const clean = rawChars.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const groups = clean.match(/.{1,4}/g) || [];
  return groups.join('-');
}

export function normalizeRecoveryToken(input: string): string {
  return String(input || '')
    .toUpperCase()
    .replace(/[\s\-_]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

export function generateRecoveryToken(): string {
  const randomBytes = new Uint8Array(PAYLOAD_CHARS);
  globalThis.crypto.getRandomValues(randomBytes);
  let payload = '';
  for (let i = 0; i < PAYLOAD_CHARS; i++) {
    payload += ALPHABET[randomBytes[i] % 32];
  }
  const checksum = computeChecksum(payload);
  return formatRecoveryToken(payload + checksum);
}

export function validateRecoveryTokenChecksum(input: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeRecoveryToken(input);
  if (normalized.length !== PAYLOAD_CHARS + CHECKSUM_CHARS) {
    return {
      valid: false,
      normalized,
      error: `Expected ${PAYLOAD_CHARS + CHECKSUM_CHARS} characters (got ${normalized.length}). Check for missing characters.`,
    };
  }
  for (const ch of normalized) {
    if (!ALPHABET.includes(ch)) {
      return { valid: false, normalized, error: `Invalid character "${ch}". Only letters and digits 0-9 (no I, L, O, U) are used.` };
    }
  }
  const payload = normalized.slice(0, PAYLOAD_CHARS);
  const checksum = normalized.slice(PAYLOAD_CHARS);
  if (computeChecksum(payload) !== checksum) {
    return { valid: false, normalized, error: 'Check characters do not match — there may be a typo in your recovery token.' };
  }
  return { valid: true, normalized };
}

export function getRecoveryTokenLastGroup(token: string): string {
  const groups = formatRecoveryToken(normalizeRecoveryToken(token)).split('-');
  return groups[groups.length - 1] || '';
}

async function hkdfDeriveHex(tokenNormalized: string, label: string, saltHex = ''): Promise<string> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(tokenNormalized),
    'HKDF',
    false,
    ['deriveBits']
  );
  const saltBytes = saltHex
    ? new Uint8Array(saltHex.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)))
    : enc.encode('thittam-hkdf-static-domain-v1');
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: saltBytes as BufferSource,
      info: enc.encode(label),
    },
    baseKey,
    256
  );
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Derives the server verifier (sent to server for hashing; never exposes the vault wrap key).
 */
export async function deriveServerVerifier(rawToken: string): Promise<string> {
  const normalized = normalizeRecoveryToken(rawToken);
  return hkdfDeriveHex(normalized, HKDF_INFO_VERIFIER);
}

/**
 * Derives the client-only vault wrap key (never sent to or derivable by the server).
 */
export async function deriveVaultWrapKey(rawToken: string): Promise<string> {
  const normalized = normalizeRecoveryToken(rawToken);
  return hkdfDeriveHex(normalized, HKDF_INFO_VAULT_WRAP);
}

/**
 * Computes salted SHA-256 hash of the HKDF server verifier for DB storage.
 */
export async function hashServerVerifier(verifierHex: string, saltHex?: string): Promise<{ hash: string; salt: string }> {
  const saltBytes = saltHex
    ? new Uint8Array(saltHex.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)))
    : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const salt = Array.from(saltBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${salt}:${verifierHex}`)
  );
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { hash, salt };
}

/**
 * Generates a memorable 4-5 word passphrase suggestion from the bundled local wordlist.
 */
export function generatePassphraseSuggestion(wordCount = 4): string {
  const count = Math.min(6, Math.max(4, wordCount));
  const randoms = new Uint32Array(count);
  globalThis.crypto.getRandomValues(randoms);
  const words = Array.from(randoms, (n) => PASSPHRASE_WORDS[n % PASSPHRASE_WORDS.length]);
  return words.join(' ');
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
