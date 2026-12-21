import { NextResponse } from 'next/server';
import { SECURITY_HEADERS } from '@/lib/security';
import { env } from '@/lib/env';

const startedAt = Date.now();

/**
 * Liveness probe — fast, dependency-free check for container orchestration.
 */
export async function GET() {
  return NextResponse.json(
    {
      status: 'ok',
      service: 'thittam-pm',
      version: env.appVersion,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' } }
  );
}
