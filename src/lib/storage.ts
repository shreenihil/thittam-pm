import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env } from './env';
import { logger } from './logger';

/**
 * Strict allowlist of permitted file extensions & MIME types.
 * Explicitly excludes executable, script, HTML, and SVG formats to prevent stored XSS / RCE.
 */
export const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.txt', '.csv', '.md', '.json',
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.zip',
]);

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
]);

const SAFE_INLINE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf']);

export function validateUpload(fileName: string, mimeType: string, sizeBytes: number): { valid: boolean; error?: string; normalizedMime: string; safeExt: string } {
  if (!fileName || typeof fileName !== 'string') {
    return { valid: false, error: 'Invalid file name', normalizedMime: '', safeExt: '' };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, error: 'Uploaded file is empty', normalizedMime: '', safeExt: '' };
  }
  if (sizeBytes > env.maxUploadBytes) {
    const maxMb = Math.round(env.maxUploadBytes / (1024 * 1024));
    return { valid: false, error: `File exceeds maximum allowed size (${maxMb} MB)`, normalizedMime: '', safeExt: '' };
  }

  const baseName = path.basename(fileName);
  const ext = path.extname(baseName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { valid: false, error: `File type "${ext || 'unknown'}" is not permitted`, normalizedMime: '', safeExt: '' };
  }

  const normalizedMime = (mimeType || 'application/octet-stream').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    return { valid: false, error: `MIME type "${normalizedMime}" is not permitted`, normalizedMime: '', safeExt: '' };
  }

  return { valid: true, normalizedMime, safeExt: ext };
}

export function isInlineSafeMime(mimeType: string): boolean {
  return SAFE_INLINE_MIMES.has((mimeType || '').toLowerCase().split(';')[0].trim());
}

/**
 * Generates a collision-resistant storage key without user-controlled path segments.
 */
export function generateStorageKey(safeExt: string): string {
  return `${Date.now()}_${crypto.randomBytes(12).toString('hex')}${safeExt}`;
}

/**
 * Resolves a local file path safely and prevents path traversal (CWE-22).
 */
export function resolveSafeLocalPath(storageKey: string): string | null {
  if (!storageKey || typeof storageKey !== 'string') return null;
  if (storageKey.includes('\0') || storageKey.includes('..') || path.isAbsolute(storageKey)) {
    return null;
  }
  const baseDir = path.resolve(env.uploadDir);
  const target = path.resolve(baseDir, path.basename(storageKey));
  if (!target.startsWith(baseDir + path.sep)) {
    return null;
  }
  return target;
}

function buildS3Url(key: string): string | null {
  const { configured, endpoint, bucket, region } = env.s3;
  if (!configured) return null;
  const safeKey = encodeURIComponent(path.basename(key));
  if (endpoint) {
    return `${endpoint.replace(/\/$/, '')}/${bucket}/${safeKey}`;
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${safeKey}`;
}

/**
 * Signs an S3 request using AWS Signature V4 (no extra SDK dependency required).
 */
function signS3Request(method: string, urlStr: string, body: Buffer, contentType?: string): Record<string, string> {
  const { accessKeyId, secretAccessKey, region } = env.s3;
  const url = new URL(urlStr);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash('sha256').update(body).digest('hex');

  const headers: Record<string, string> = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    headers['content-type'] = contentType;
  }

  const sortedHeaderKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headers[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');
  const canonicalRequest = [method, url.pathname, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    crypto.createHash('sha256').update(canonicalRequest).digest('hex'),
  ].join('\n');

  const hmac = (key: Buffer | string, data: string) => crypto.createHmac('sha256', key).update(data).digest();
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return headers;
}

/**
 * Persists uploaded bytes to S3-compatible storage when configured, with automatic local disk fallback.
 */
export async function storeFile(storageKey: string, data: Buffer, mimeType: string): Promise<'s3' | 'local'> {
  const s3Url = buildS3Url(storageKey);
  if (s3Url) {
    try {
      const headers = signS3Request('PUT', s3Url, data, mimeType);
      const res = await fetch(s3Url, { method: 'PUT', headers, body: new Uint8Array(data) });
      if (res.ok) return 's3';
      logger.warn('S3 upload failed, falling back to local storage', { status: res.status, key: storageKey });
    } catch (err) {
      logger.warn('S3 upload unreachable, falling back to local storage', { key: storageKey, err });
    }
  }

  const baseDir = path.resolve(env.uploadDir);
  if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true });
  }
  const safePath = resolveSafeLocalPath(storageKey);
  if (!safePath) throw new Error('Invalid storage path');
  fs.writeFileSync(safePath, data);
  return 'local';
}

export async function readStoredFile(storageKey: string): Promise<Buffer | null> {
  const s3Url = buildS3Url(storageKey);
  if (s3Url) {
    try {
      const headers = signS3Request('GET', s3Url, Buffer.alloc(0));
      const res = await fetch(s3Url, { method: 'GET', headers });
      if (res.ok) {
        return Buffer.from(await res.arrayBuffer());
      }
    } catch (err) {
      logger.warn('S3 download failed, trying local fallback', { key: storageKey, err });
    }
  }

  const safePath = resolveSafeLocalPath(storageKey);
  if (!safePath || !fs.existsSync(safePath)) return null;
  return fs.readFileSync(safePath);
}

export async function deleteStoredFile(storageKey: string): Promise<void> {
  const s3Url = buildS3Url(storageKey);
  if (s3Url) {
    try {
      const headers = signS3Request('DELETE', s3Url, Buffer.alloc(0));
      await fetch(s3Url, { method: 'DELETE', headers });
    } catch (err) {
      logger.warn('S3 delete failed', { key: storageKey, err });
    }
  }

  const safePath = resolveSafeLocalPath(storageKey);
  if (safePath && fs.existsSync(safePath)) {
    fs.unlinkSync(safePath);
  }
}
