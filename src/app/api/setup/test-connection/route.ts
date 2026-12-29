import { NextResponse } from 'next/server';
import { validateBackendUrl } from '@/lib/registration/ssrf';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export interface ConnectionCheckItem {
  id: 'reachable' | 'https' | 'login' | 'database' | 'version';
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
  fix: string;
}

async function probeJson(url: string): Promise<{ ok: boolean; status?: number; json?: any; errMsg?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    const json = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, json };
  } catch (err: any) {
    return { ok: false, errMsg: err?.cause?.code || err?.message || 'network error' };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 15, windowMs: 60 * 1000, keyPrefix: 'setup_test_conn' });
  if (!rl.isAllowed) return rl.response!;

  const body = await req.json().catch(() => ({}));
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const hadTrailingSlash = /\/+$/.test(rawUrl);

  const check = validateBackendUrl(rawUrl, true);
  if (!check.valid || !check.normalizedUrl) {
    const tip = rawUrl && !/^https?:\/\//i.test(rawUrl)
      ? 'Start the address with https:// (or http://localhost:3000 for testing on your computer).'
      : check.error?.includes('HTTPS')
        ? 'Use https:// for remote servers so passwords stay encrypted.'
        : 'Enter a valid server address like https://pm.yourcompany.com';
    return NextResponse.json(
      {
        ok: false,
        normalizedUrl: rawUrl,
        checks: [
          { id: 'reachable', label: 'Server address valid', status: 'fail', detail: check.error || 'Invalid URL.', fix: tip },
        ],
      },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  const base = check.normalizedUrl;
  const isHttps = base.startsWith('https://');
  const isLocal = base.includes('://localhost') || base.includes('://127.0.0.1');

  const [health, ready, authCfg] = await Promise.all([
    probeJson(`${base}/api/health`),
    probeJson(`${base}/api/ready`),
    probeJson(`${base}/api/auth/config`),
  ]);

  const reachableFailTip = (() => {
    const msg = String(health.errMsg || '').toLowerCase();
    if (msg.includes('cert') || msg.includes('tls') || msg.includes('ssl')) {
      return 'The SSL/HTTPS certificate looks expired or untrusted. Restart Caddy or renew your certificate.';
    }
    if (msg.includes('econnrefused')) {
      return 'Nothing answered on that port. Make sure the backend is started (run ./start.sh or docker compose up -d).';
    }
    if (msg.includes('enotfound')) {
      return 'Domain name was not found. Double-check spelling and DNS settings.';
    }
    if (msg.includes('abort')) {
      return 'The server took too long to answer. Check your firewall allows ports 80/443 (or 3000 locally).';
    }
    return 'Check that the backend is running, the port is right, and CORS/firewall allows this address.';
  })();

  const serverVersion = health.json?.version || null;
  const localVersion = process.env.APP_VERSION || '2.0.0';
  const versionMatch = !serverVersion || serverVersion.split('.')[0] === localVersion.split('.')[0];

  const checks: ConnectionCheckItem[] = [
    {
      id: 'reachable',
      label: 'Server reachable',
      status: health.ok ? 'pass' : 'fail',
      detail: health.ok
        ? `Responded cleanly${hadTrailingSlash ? ' (extra trailing slash removed automatically)' : ''}.`
        : `Could not connect (${health.status || health.errMsg || 'unreachable'}).`,
      fix: health.ok ? 'No action needed.' : reachableFailTip,
    },
    {
      id: 'https',
      label: 'Secure HTTPS connection',
      status: isHttps ? 'pass' : isLocal ? 'warn' : 'fail',
      detail: isHttps ? 'Encrypted with HTTPS.' : isLocal ? 'Local HTTP — fine on your own computer.' : 'Not using HTTPS.',
      fix: isHttps ? 'No action needed.' : 'Change http:// to https:// or run scripts/install_cloud.sh for free automatic HTTPS.',
    },
    {
      id: 'login',
      label: 'Sign-in & registration ready',
      status: authCfg.ok ? 'pass' : health.ok ? 'warn' : 'fail',
      detail: authCfg.ok
        ? `Active mode: ${authCfg.json?.mode || 'invite-only'}${authCfg.json?.needsOwnerSetup ? ' (ready for first-run Owner Setup)' : ''}.`
        : 'Could not read /api/auth/config.',
      fix: authCfg.ok ? 'No action needed.' : 'Confirm your backend implements the Thittam OpenAPI contract (/api/auth/config).',
    },
    {
      id: 'database',
      label: 'Database ready',
      status: ready.ok ? 'pass' : 'fail',
      detail: ready.ok ? 'Database responded and is healthy.' : 'Database readiness check failed.',
      fix: ready.ok ? 'No action needed.' : 'Check that PostgreSQL/SQLite is running and migrations have been applied.',
    },
    {
      id: 'version',
      label: 'App & backend version match',
      status: versionMatch ? 'pass' : 'warn',
      detail: serverVersion ? `Backend v${serverVersion} (app v${localVersion}).` : 'Backend did not report a version.',
      fix: versionMatch ? 'No action needed.' : 'Update the app and backend to the same major version.',
    },
  ];

  const allOk = checks.every((c) => c.status !== 'fail');
  return NextResponse.json(
    { ok: allOk, normalizedUrl: base, needsOwnerSetup: Boolean(authCfg.json?.needsOwnerSetup), checks },
    { headers: SECURITY_HEADERS }
  );
}
