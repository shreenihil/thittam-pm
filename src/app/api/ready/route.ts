import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { SECURITY_HEADERS } from '@/lib/security';
import { env } from '@/lib/env';
import fs from 'fs';

/**
 * Readiness probe — verifies database connectivity and storage backend availability.
 */
export async function GET() {
  const checks: Record<string, { status: 'ok' | 'degraded' | 'error'; detail?: string }> = {};
  let ready = true;

  try {
    await db.$queryRaw`SELECT 1`;
    checks.database = { status: 'ok' };
  } catch (err) {
    ready = false;
    checks.database = { status: 'error', detail: 'Database query failed' };
  }

  if (env.s3.configured) {
    checks.storage = { status: 'ok', detail: 's3-configured' };
  } else {
    try {
      const dir = env.uploadDir;
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      checks.storage = { status: 'ok', detail: 'local-filesystem' };
    } catch {
      checks.storage = { status: 'degraded', detail: 'upload-dir-not-writable' };
    }
  }

  checks.redis = env.redisUrl
    ? { status: 'ok', detail: 'configured' }
    : { status: 'ok', detail: 'in-memory-fallback' };

  return NextResponse.json(
    {
      ready,
      version: env.appVersion,
      checks,
      timestamp: new Date().toISOString(),
    },
    { status: ready ? 200 : 503, headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' } }
  );
}
