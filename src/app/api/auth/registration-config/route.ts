import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getRegistrationSettings } from '@/lib/registration/settings';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export const dynamic = 'force-dynamic';

/**
 * Public non-secret registration config for Login/Signup UX.
 * Server enforces all rules independently.
 */
export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 120, windowMs: 60 * 1000, keyPrefix: 'reg_config' });
  if (!rl.isAllowed) return rl.response!;

  const [settings, userCount] = await Promise.all([
    getRegistrationSettings(),
    db.user.count(),
  ]);

  return NextResponse.json(
    {
      needsSetup: userCount === 0,
      registrationMode: settings.registrationMode,
      requireManualApproval: settings.requireManualApproval,
      allowPlusAlias: settings.allowPlusAlias,
      termsVersion: settings.termsVersion,
      privacyVersion: settings.privacyVersion,
      captcha: {
        provider: process.env.CAPTCHA_PROVIDER || null,
        siteKey: process.env.CAPTCHA_SITE_KEY || null,
      },
      backendAdapter: process.env.AUTH_BACKEND_ADAPTER || 'prisma',
    },
    { status: 200, headers: { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' } }
  );
}
