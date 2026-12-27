/**
 * SSRF & TLS guard for user-configured BYO backend URLs.
 * Blocks non-HTTP(S) schemes, cloud metadata IPs, link-local addresses, and
 * enforces HTTPS for all non-localhost destinations.
 */

const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.azure.internal',
  '0.0.0.0',
]);

function isPrivateOrLinkLocalIpv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function validateBackendUrl(raw: string, allowPrivateLan = false): { valid: boolean; normalizedUrl?: string; error?: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { valid: false, error: 'Backend URL is not a valid URL.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only http:// and https:// URLs are permitted.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host)) {
    return { valid: false, error: 'Blocked metadata/reserved host (SSRF protection).' };
  }

  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!isLocal && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Remote backend URLs must use HTTPS.' };
  }

  if (!allowPrivateLan && !isLocal && isPrivateOrLinkLocalIpv4(host)) {
    return { valid: false, error: 'Private/link-local IP addresses are blocked by SSRF policy.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Embedded URL credentials are not allowed.' };
  }

  return { valid: true, normalizedUrl: parsed.origin + parsed.pathname.replace(/\/$/, '') };
}
