import { getSafeStorageItem, setSafeStorageItem } from '@/lib/compat';

/**
 * Local-First Encrypted Profile Vault (v2).
 * - Zero network calls.
 * - PBKDF2-SHA256 >= 600,000 iterations with random per-profile 128-bit salt.
 * - Random 256-bit AES-GCM Data Encryption Key (DEK) wrapped independently by:
 *     (1) Passphrase-derived KEK
 *     (2) One-time CSPRNG Recovery Key-derived KEK
 * - Every record uses a unique 96-bit IV under AES-256-GCM.
 * - Never persists passphrase, recovery key, or unwrapped DEK.
 * - Exponential backoff throttling + optional wipe-after-N-failures (off by default).
 */

export const LOCAL_VAULT_STORAGE_KEY = 'thittam_local_vault_v1';
export const LOCAL_PROFILES_INDEX_KEY = 'thittam_local_profiles_v2';
export const PBKDF2_ITERATIONS = 600_000;
const DEFAULT_IDLE_LOCK_MS = 15 * 60 * 1000;

export interface LocalVaultProfile {
  name: string;
  email: string;
  createdAt: string;
  termsAcceptedAt: string;
  privacyAcceptedAt: string;
}

export interface LocalRecord {
  id: string; // Client-generated UUIDv7
  kind: 'project' | 'task' | 'note';
  title: string;
  payload: Record<string, unknown>;
  updatedAt: string;
}

export interface EncryptedField {
  ivB64: string;
  ciphertextB64: string;
}

export interface LocalVaultV2 {
  version: 2;
  profileId: string; // UUIDv7
  displayName: string;
  email?: string;
  localRole: 'LOCAL_OWNER'; // Grants ZERO privileges on any server
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  recoverySaltB64: string;
  wrappedDekPassphrase: EncryptedField;
  wrappedDekRecovery: EncryptedField;
  keyCheckBlob: EncryptedField;
  records: Array<{ id: string; kind: LocalRecord['kind']; updatedAt: string; encrypted: EncryptedField }>;
  failedAttempts: number;
  lockedUntilMs: number;
  wipeAfterFailures: number | null; // null = disabled (default)
  autoLockIdleMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface EncryptedVaultBlob {
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

function toB64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
}

function fromB64(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/**
 * Generates a RFC 9562 UUIDv7 (time-ordered, collision-free for offline-first merging).
 */
export function generateUuidV7(nowMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const ts = BigInt(nowMs);
  bytes[0] = Number((ts >> BigInt(40)) & BigInt(0xff));
  bytes[1] = Number((ts >> BigInt(32)) & BigInt(0xff));
  bytes[2] = Number((ts >> BigInt(24)) & BigInt(0xff));
  bytes[3] = Number((ts >> BigInt(16)) & BigInt(0xff));
  bytes[4] = Number((ts >> BigInt(8)) & BigInt(0xff));
  bytes[5] = Number(ts & BigInt(0xff));
  bytes[6] = (bytes[6] & 0x0f) | 0x70; // version 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateRecoveryKey(): string {
  const bytes = new Uint8Array(24); // 192 bits entropy formatted cleanly
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return hex.match(/.{1,6}/g)!.join('-');
}

async function deriveKek(secret: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptWithKey(key: CryptoKey, plaintext: Uint8Array): Promise<EncryptedField> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext as BufferSource
  );
  return { ivB64: toB64(iv), ciphertextB64: toB64(new Uint8Array(ct)) };
}

async function decryptWithKey(key: CryptoKey, field: EncryptedField): Promise<Uint8Array> {
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(field.ivB64) as BufferSource },
    key,
    fromB64(field.ciphertextB64) as BufferSource
  );
  return new Uint8Array(plain);
}

const KEY_CHECK_SENTINEL = 'THITTAM_VAULT_OK_V2';

export async function createLocalVaultProfile(params: {
  displayName: string;
  email?: string;
  passphrase: string;
  wipeAfterFailures?: number | null;
  autoLockIdleMs?: number;
  iterations?: number;
}): Promise<{ vault: LocalVaultV2; recoveryKey: string; rawDek: Uint8Array }> {
  const name = params.displayName.trim();
  if (name.length < 2) throw new Error('Display name must be at least 2 characters.');
  if (params.passphrase.length < 12) throw new Error('Vault passphrase must be at least 12 characters long.');

  const iterations = Math.max(PBKDF2_ITERATIONS, params.iterations || PBKDF2_ITERATIONS);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const recoverySalt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const rawDek = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const recoveryKey = generateRecoveryKey();

  const passKek = await deriveKek(params.passphrase, salt, iterations);
  const recKek = await deriveKek(recoveryKey, recoverySalt, iterations);
  const dekCryptoKey = await globalThis.crypto.subtle.importKey('raw', rawDek, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);

  const wrappedDekPassphrase = await encryptWithKey(passKek, rawDek);
  const wrappedDekRecovery = await encryptWithKey(recKek, rawDek);
  const keyCheckBlob = await encryptWithKey(dekCryptoKey, new TextEncoder().encode(KEY_CHECK_SENTINEL));

  const now = new Date().toISOString();
  const vault: LocalVaultV2 = {
    version: 2,
    profileId: generateUuidV7(),
    displayName: name,
    email: params.email?.trim().toLowerCase() || undefined,
    localRole: 'LOCAL_OWNER',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltB64: toB64(salt),
    recoverySaltB64: toB64(recoverySalt),
    wrappedDekPassphrase,
    wrappedDekRecovery,
    keyCheckBlob,
    records: [],
    failedAttempts: 0,
    lockedUntilMs: 0,
    wipeAfterFailures: params.wipeAfterFailures && params.wipeAfterFailures >= 3 ? params.wipeAfterFailures : null,
    autoLockIdleMs: params.autoLockIdleMs || DEFAULT_IDLE_LOCK_MS,
    createdAt: now,
    updatedAt: now,
  };

  return { vault, recoveryKey, rawDek };
}

export async function unlockLocalVault(
  vault: LocalVaultV2,
  secret: string,
  method: 'passphrase' | 'recovery' = 'passphrase'
): Promise<{ ok: boolean; dek?: Uint8Array; wiped?: boolean; retryAfterMs?: number; error?: string }> {
  const nowMs = Date.now();
  if (vault.lockedUntilMs > nowMs) {
    return { ok: false, retryAfterMs: vault.lockedUntilMs - nowMs, error: `Vault temporarily locked. Try again in ${Math.ceil((vault.lockedUntilMs - nowMs) / 1000)}s.` };
  }

  try {
    const salt = fromB64(method === 'recovery' ? vault.recoverySaltB64 : vault.saltB64);
    const wrapped = method === 'recovery' ? vault.wrappedDekRecovery : vault.wrappedDekPassphrase;
    const kek = await deriveKek(secret, salt, vault.iterations);
    const rawDek = await decryptWithKey(kek, wrapped);
    const dekKey = await globalThis.crypto.subtle.importKey('raw', rawDek as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    const check = new TextDecoder().decode(await decryptWithKey(dekKey, vault.keyCheckBlob));
    if (check !== KEY_CHECK_SENTINEL) {
      throw new Error('Key check mismatch');
    }
    vault.failedAttempts = 0;
    vault.lockedUntilMs = 0;
    return { ok: true, dek: rawDek };
  } catch {
    vault.failedAttempts += 1;
    if (vault.wipeAfterFailures && vault.failedAttempts >= vault.wipeAfterFailures) {
      vault.records = [];
      return { ok: false, wiped: true, error: 'Maximum failed attempts reached. Local records wiped per profile setting.' };
    }
    // Exponential backoff: 2s, 4s, 8s, 16s... capped at 5 min
    const backoffMs = Math.min(5 * 60 * 1000, 1000 * Math.pow(2, Math.min(vault.failedAttempts, 8)));
    vault.lockedUntilMs = nowMs + backoffMs;
    return {
      ok: false,
      retryAfterMs: backoffMs,
      error: `Invalid ${method}. Backoff active (${Math.ceil(backoffMs / 1000)}s).`,
    };
  }
}

export async function addEncryptedRecord(
  vault: LocalVaultV2,
  rawDek: Uint8Array,
  record: Omit<LocalRecord, 'id' | 'updatedAt'> & { id?: string }
): Promise<LocalRecord> {
  const full: LocalRecord = {
    id: record.id || generateUuidV7(),
    kind: record.kind,
    title: record.title,
    payload: record.payload,
    updatedAt: new Date().toISOString(),
  };
  const dekKey = await globalThis.crypto.subtle.importKey('raw', rawDek as BufferSource, { name: 'AES-GCM' }, false, ['encrypt']);
  const encrypted = await encryptWithKey(dekKey, new TextEncoder().encode(JSON.stringify(full)));
  const idx = vault.records.findIndex((r) => r.id === full.id);
  const entry = { id: full.id, kind: full.kind, updatedAt: full.updatedAt, encrypted };
  if (idx >= 0) vault.records[idx] = entry;
  else vault.records.push(entry);
  vault.updatedAt = full.updatedAt;
  return full;
}

export async function readAllEncryptedRecords(vault: LocalVaultV2, rawDek: Uint8Array): Promise<LocalRecord[]> {
  const dekKey = await globalThis.crypto.subtle.importKey('raw', rawDek as BufferSource, { name: 'AES-GCM' }, false, ['decrypt']);
  const out: LocalRecord[] = [];
  for (const r of vault.records) {
    const plain = await decryptWithKey(dekKey, r.encrypted);
    out.push(JSON.parse(new TextDecoder().decode(plain)) as LocalRecord);
  }
  return out;
}

/** Zeroes sensitive key bytes in memory immediately upon lock. */
export function zeroKeyMaterial(rawDek: Uint8Array | null | undefined): void {
  if (rawDek) rawDek.fill(0);
}

/** Multi-profile device storage helpers (safe fallback when storage blocked). */
export function loadLocalProfiles(): LocalVaultV2[] {
  const raw = getSafeStorageItem(LOCAL_PROFILES_INDEX_KEY, 'local').value;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalVaultV2[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalProfiles(profiles: LocalVaultV2[]): void {
  setSafeStorageItem(LOCAL_PROFILES_INDEX_KEY, JSON.stringify(profiles), 'local');
}

export function exportEncryptedArchive(vault: LocalVaultV2): string {
  return JSON.stringify({ format: 'thittam-encrypted-profile-v2', exportedAt: new Date().toISOString(), vault }, null, 2);
}

export function importEncryptedArchive(jsonText: string): LocalVaultV2 {
  const parsed = JSON.parse(jsonText);
  const v = parsed?.vault;
  if (!v || v.version !== 2 || !v.profileId || !v.saltB64 || !v.wrappedDekPassphrase || !v.keyCheckBlob) {
    throw new Error('Invalid encrypted profile archive format.');
  }
  return v as LocalVaultV2;
}

// ---- Backward-compatible v1 helpers (used by existing /signup local mode & tests) ----
export async function encryptLocalProfile(profile: LocalVaultProfile, passphrase: string): Promise<EncryptedVaultBlob> {
  if (passphrase.length < 12) throw new Error('Vault passphrase must be at least 12 characters long.');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const kek = await deriveKek(passphrase, salt, PBKDF2_ITERATIONS);
  const enc = await encryptWithKey(kek, new TextEncoder().encode(JSON.stringify(profile)));
  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltB64: toB64(salt),
    ivB64: enc.ivB64,
    ciphertextB64: enc.ciphertextB64,
  };
}

export async function decryptLocalProfile(blob: EncryptedVaultBlob, passphrase: string): Promise<LocalVaultProfile> {
  const kek = await deriveKek(passphrase, fromB64(blob.saltB64), blob.iterations || PBKDF2_ITERATIONS);
  const plain = await decryptWithKey(kek, { ivB64: blob.ivB64, ciphertextB64: blob.ciphertextB64 });
  return JSON.parse(new TextDecoder().decode(plain)) as LocalVaultProfile;
}

export async function createAndSaveLocalVault(profile: LocalVaultProfile, passphrase: string): Promise<EncryptedVaultBlob> {
  const blob = await encryptLocalProfile(profile, passphrase);
  setSafeStorageItem(LOCAL_VAULT_STORAGE_KEY, JSON.stringify(blob), 'local');
  return blob;
}
