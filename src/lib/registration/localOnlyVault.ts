/**
 * Client-side Local-Only Profile Vault.
 * Encrypts local profile data with WebCrypto AES-256-GCM using PBKDF2-SHA256 (310,000 iterations).
 * Makes ZERO network requests — completely offline / self-contained.
 */

export const LOCAL_VAULT_STORAGE_KEY = 'thittam_local_vault_v1';
const PBKDF2_ITERATIONS = 310_000;

export interface LocalVaultProfile {
  name: string;
  email: string;
  createdAt: string;
  termsAcceptedAt: string;
  privacyAcceptedAt: string;
}

interface EncryptedVaultBlob {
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

async function deriveVaultKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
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

export async function encryptLocalProfile(profile: LocalVaultProfile, passphrase: string): Promise<EncryptedVaultBlob> {
  if (passphrase.length < 12) {
    throw new Error('Vault passphrase must be at least 12 characters long.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(passphrase, salt, PBKDF2_ITERATIONS);
  const encoded = new TextEncoder().encode(JSON.stringify(profile));
  const cipher = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltB64: toB64(salt),
    ivB64: toB64(iv),
    ciphertextB64: toB64(new Uint8Array(cipher)),
  };
}

export async function decryptLocalProfile(blob: EncryptedVaultBlob, passphrase: string): Promise<LocalVaultProfile> {
  const salt = fromB64(blob.saltB64);
  const iv = fromB64(blob.ivB64);
  const ciphertext = fromB64(blob.ciphertextB64);
  const key = await deriveVaultKey(passphrase, salt, blob.iterations || PBKDF2_ITERATIONS);
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  );
  return JSON.parse(new TextDecoder().decode(plain)) as LocalVaultProfile;
}

export async function createAndSaveLocalVault(profile: LocalVaultProfile, passphrase: string): Promise<EncryptedVaultBlob> {
  const blob = await encryptLocalProfile(profile, passphrase);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(LOCAL_VAULT_STORAGE_KEY, JSON.stringify(blob));
  }
  return blob;
}
