/**
 * Universal Browser, Device, Input, Storage, and Locale Compatibility Helpers.
 * Zero user-agent sniffing — strictly feature detection & progressive enhancement.
 */

const memoryFallback = new Map<string, string>();

export interface StorageAccessResult {
  ok: boolean;
  value: string | null;
  usingFallback: boolean;
  error?: string;
}

export function getSafeStorageItem(key: string, scope: 'local' | 'session' = 'local'): StorageAccessResult {
  if (typeof window !== 'undefined') {
    try {
      const store = scope === 'session' ? window.sessionStorage : window.localStorage;
      return { ok: true, value: store.getItem(key), usingFallback: false };
    } catch (err: any) {
      return {
        ok: true,
        value: memoryFallback.get(`${scope}:${key}`) ?? null,
        usingFallback: true,
        error: err?.name || 'StorageBlocked',
      };
    }
  }
  return { ok: true, value: memoryFallback.get(`${scope}:${key}`) ?? null, usingFallback: true };
}

export function setSafeStorageItem(key: string, value: string, scope: 'local' | 'session' = 'local'): StorageAccessResult {
  memoryFallback.set(`${scope}:${key}`, value);
  if (typeof window !== 'undefined') {
    try {
      const store = scope === 'session' ? window.sessionStorage : window.localStorage;
      store.setItem(key, value);
      return { ok: true, value, usingFallback: false };
    } catch (err: any) {
      return {
        ok: false,
        value,
        usingFallback: true,
        error: err?.name === 'QuotaExceededError' ? 'Storage quota exceeded; using temporary memory.' : 'Browser storage blocked; using temporary memory.',
      };
    }
  }
  return { ok: true, value, usingFallback: true };
}

/**
 * Clipboard copy with progressive fallback for non-HTTPS LAN origins & older WebViews.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.insetBlockStart = '-9999px';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * IME composition guard: prevents Enter from prematurely submitting CJK/Indic IME text.
 */
export function isImeComposing(event: { nativeEvent?: { isComposing?: boolean }; isComposing?: boolean; keyCode?: number }): boolean {
  return Boolean(event?.isComposing || event?.nativeEvent?.isComposing || event?.keyCode === 229);
}

/**
 * Feature detection snapshot (never UA-sniffed).
 */
export function detectBrowserCapabilities() {
  if (typeof window === 'undefined') {
    return {
      containerQueries: true,
      broadcastChannel: false,
      webCrypto: false,
      clipboard: false,
      serviceWorker: false,
      structuredClone: typeof structuredClone === 'function',
      webAuthn: false,
      saveData: false,
      reducedMotion: false,
    };
  }
  const conn = (navigator as any).connection;
  return {
    containerQueries: typeof CSS !== 'undefined' && typeof CSS.supports === 'function' ? CSS.supports('container-type: inline-size') : false,
    broadcastChannel: 'BroadcastChannel' in window,
    webCrypto: Boolean(window.crypto && window.crypto.subtle),
    clipboard: Boolean(navigator.clipboard && typeof navigator.clipboard.writeText === 'function'),
    serviceWorker: 'serviceWorker' in navigator,
    structuredClone: typeof window.structuredClone === 'function',
    webAuthn: 'PublicKeyCredential' in window,
    saveData: Boolean(conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g'),
    reducedMotion: typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  };
}

/**
 * Safe structuredClone fallback for older Safari/WebView targets.
 */
export function safeClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Locale-aware Intl formatters (dates, numbers, currencies, relative time).
 */
export function formatLocalDate(input: Date | string | number, locale?: string, opts?: Intl.DateTimeFormatOptions): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale || undefined, opts || { dateStyle: 'medium' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatLocalNumber(value: number, locale?: string, opts?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(locale || undefined, opts).format(value);
  } catch {
    return String(value);
  }
}

export function formatLocalCurrency(value: number, currency = 'USD', locale?: string): string {
  try {
    return new Intl.NumberFormat(locale || undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${currency} ${value.toLocaleString()}`;
  }
}

export function formatRelativeTime(input: Date | string | number, locale?: string): string {
  const date = input instanceof Date ? input : new Date(input);
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  try {
    const rtf = new Intl.RelativeTimeFormat(locale || undefined, { numeric: 'auto' });
    const abs = Math.abs(diffSec);
    if (abs < 60) return rtf.format(diffSec, 'second');
    if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    return rtf.format(Math.round(diffSec / 86400), 'day');
  } catch {
    return formatLocalDate(date, locale);
  }
}
