import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { SECURITY_HEADERS } from '@/lib/security';
import { env } from '@/lib/env';

/**
 * Public SLA / service status endpoint (sanitized — no PII, secrets, or internal topology).
 */
export async function GET() {
  let dbStatus: 'operational' | 'outage' = 'operational';
  let dbLatencyMs = 0;

  try {
    const t0 = Date.now();
    await db.$queryRaw`SELECT 1`;
    dbLatencyMs = Date.now() - t0;
  } catch {
    dbStatus = 'outage';
  }

  const overall = dbStatus === 'operational' ? 'operational' : 'degraded';

  return NextResponse.json(
    {
      status: overall,
      service: 'Thittam PM',
      version: env.appVersion,
      apiVersion: '1',
      slaTarget: '99.9%',
      components: {
        web: 'operational',
        api: overall,
        database: { status: dbStatus, latencyMs: dbLatencyMs },
        realtime: (global as Record<string, unknown>).io ? 'operational' : 'standalone',
        storage: env.s3.configured ? 'operational (s3)' : 'operational (local)',
      },
      timestamp: new Date().toISOString(),
    },
    { status: overall === 'operational' ? 200 : 503, headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' } }
  );
}
