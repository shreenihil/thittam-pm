import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export interface DoctorCheck {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'fail';
  detail: string;
  fix: string;
}

export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 20, windowMs: 60 * 1000, keyPrefix: 'admin_doctor' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const checks: DoctorCheck[] = [];

  // 1. Database connectivity
  try {
    const t0 = Date.now();
    await db.user.count();
    checks.push({
      id: 'database',
      label: 'Database connection',
      status: 'ok',
      detail: `Connected cleanly (${Date.now() - t0} ms).`,
      fix: 'No action needed.',
    });
  } catch {
    checks.push({
      id: 'database',
      label: 'Database connection',
      status: 'fail',
      detail: 'Could not reach the database.',
      fix: 'Make sure the database is running and DATABASE_URL in .env is correct, then restart the app.',
    });
  }

  // 2. Upload folder writable
  const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
  try {
    fs.mkdirSync(uploadDir, { recursive: true });
    fs.accessSync(uploadDir, fs.constants.W_OK);
    checks.push({
      id: 'uploads',
      label: 'File storage folder',
      status: 'ok',
      detail: `Writable (${uploadDir}).`,
      fix: 'No action needed.',
    });
  } catch {
    checks.push({
      id: 'uploads',
      label: 'File storage folder',
      status: 'fail',
      detail: `Cannot write to ${uploadDir}.`,
      fix: 'Grant write permission to the uploads folder or configure S3 storage in .env.',
    });
  }

  // 3. Disk space (best-effort via Node statfsSync)
  try {
    const fsAny = fs as unknown as { statfsSync?: (p: string) => { bavail: number; bsize: number } };
    if (typeof fsAny.statfsSync === 'function') {
      const stat = fsAny.statfsSync(process.cwd());
      const freeGb = (stat.bavail * stat.bsize) / (1024 ** 3);
      checks.push({
        id: 'disk',
        label: 'Free disk space',
        status: freeGb < 1 ? 'fail' : freeGb < 5 ? 'warn' : 'ok',
        detail: `${freeGb.toFixed(1)} GB free.`,
        fix: freeGb < 5 ? 'Free up space or expand your disk volume before backups fill up.' : 'No action needed.',
      });
    }
  } catch {
    // Non-fatal on restricted filesystems
  }

  // 4. Email / SMTP
  const hasSmtp = Boolean(process.env.SMTP_HOST?.trim());
  checks.push({
    id: 'smtp',
    label: 'Email sending (SMTP)',
    status: hasSmtp ? 'ok' : 'warn',
    detail: hasSmtp ? `Configured (${process.env.SMTP_HOST}).` : 'Not configured yet.',
    fix: hasSmtp
      ? 'Click "Send Test Email" in Settings to confirm delivery.'
      : 'Add SMTP_HOST, SMTP_USER, and SMTP_PASS in .env so users receive invite and security alert emails.',
  });

  // 5. HTTPS / Secure transport
  const proto = req.headers.get('x-forwarded-proto') || (req.url.startsWith('https://') ? 'https' : 'http');
  const isLocal = req.url.includes('localhost') || req.url.includes('127.0.0.1');
  checks.push({
    id: 'https',
    label: 'HTTPS encryption',
    status: proto === 'https' ? 'ok' : isLocal ? 'warn' : 'fail',
    detail: proto === 'https' ? 'Active (traffic is encrypted).' : isLocal ? 'Running locally over HTTP (fine for testing).' : 'Serving over plain HTTP on a non-local address.',
    fix: proto === 'https'
      ? 'No action needed.'
      : 'Use the included Caddy reverse proxy (scripts/install_cloud.sh) for automatic free HTTPS.',
  });

  // 6. Clock sync sanity note
  checks.push({
    id: 'clock',
    label: 'Server clock',
    status: 'ok',
    detail: new Date().toISOString(),
    fix: 'Keep NTP time sync enabled so 24-hour invite links and sessions expire accurately.',
  });

  return NextResponse.json(
    {
      version: process.env.APP_VERSION || '2.0.0',
      nodeVersion: process.version,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryFreeMb: Math.round(os.freemem() / (1024 * 1024)),
      smtpConfigured: hasSmtp,
      overall: checks.some((c) => c.status === 'fail') ? 'fail' : checks.some((c) => c.status === 'warn') ? 'warn' : 'ok',
      checks,
    },
    { headers: SECURITY_HEADERS }
  );
}
