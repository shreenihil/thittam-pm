import { NextResponse } from 'next/server';
import { getHostCapabilities, getRecommendedPoolSize } from '@/lib/capabilities';
import { SECURITY_HEADERS } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET() {
  const caps = getHostCapabilities();
  return NextResponse.json(
    {
      ...caps,
      recommendedPoolSize: getRecommendedPoolSize(caps),
      version: process.env.APP_VERSION || '2.0.0',
      cronEndpoints: ['/api/cron/jobs', '/api/cron/reminders', '/api/cron/digests', '/api/cron/cleanup'],
    },
    {
      headers: {
        ...SECURITY_HEADERS,
        'Cache-Control': 'public, max-age=15, stale-while-revalidate=30',
      },
    }
  );
}
