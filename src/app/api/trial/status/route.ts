import { NextResponse } from 'next/server';
import { SECURITY_HEADERS } from '@/lib/security';

export const dynamic = 'force-dynamic';

/**
 * Returns whether isolated Trial Mode is enabled via ENABLE_TRIAL_MODE.
 * Zero DB, cookie, or session interaction.
 */
export async function GET() {
  return NextResponse.json(
    { enabled: process.env.ENABLE_TRIAL_MODE === 'true' },
    { status: 200, headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' } }
  );
}
