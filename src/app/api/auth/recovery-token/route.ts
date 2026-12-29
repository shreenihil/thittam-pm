import { NextResponse } from 'next/server';
import { getAuthSession, comparePassword } from '@/lib/auth';
import { db } from '@/lib/db';
import { appendAuthAudit } from '@/lib/registration/audit';
import { sendAuthEmail, getAppBaseUrl } from '@/lib/registration/mailer';
import {
  deriveServerVerifier,
  hashServerVerifier,
  validateRecoveryTokenChecksum,
} from '@/lib/registration/recoveryToken';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS, safeJsonParse } from '@/lib/security';

const RECOVERY_HEADERS = {
  ...SECURITY_HEADERS,
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

async function getActiveRecoveryPolicy(): Promise<'token-only' | 'token-and-email'> {
  const row = await db.activityLog.findFirst({
    where: { entityType: 'enterprise_settings', entityId: 'default' },
    orderBy: { createdAt: 'desc' },
    select: { meta: true },
  });
  const parsed = row?.meta ? safeJsonParse<{ recoveryPolicy?: string }>(row.meta, {}) : {};
  const val = parsed.recoveryPolicy || process.env.RECOVERY_POLICY || 'token-only';
  return val === 'token-and-email' ? 'token-and-email' : 'token-only';
}

export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 30, windowMs: 60 * 1000, keyPrefix: 'recovery_token_get' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: RECOVERY_HEADERS });

  const [record, policy] = await Promise.all([
    db.recoveryToken.findUnique({
      where: { userId: session.id },
      select: { id: true, createdAt: true, lastUsedAt: true, updatedAt: true },
    }),
    getActiveRecoveryPolicy(),
  ]);

  return NextResponse.json(
    {
      exists: Boolean(record),
      createdAt: record?.createdAt ?? null,
      lastUsedAt: record?.lastUsedAt ?? null,
      updatedAt: record?.updatedAt ?? null,
      policy,
    },
    { headers: RECOVERY_HEADERS }
  );
}

/**
 * Registers the initial Recovery Token verifier hash or regenerates it (step-up auth required).
 * Prefers client-computed HKDF `verifierHex` so the raw token and vault wrap key never leave the browser.
 */
export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 10, windowMs: 60 * 1000, keyPrefix: 'recovery_token_post' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: RECOVERY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const existing = await db.recoveryToken.findUnique({
    where: { userId: session.id },
    select: { id: true },
  });

  // Always require step-up password confirmation when regenerating an existing token
  if (existing || body.requireStepUp !== false) {
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    if (!currentPassword) {
      return NextResponse.json(
        { error: 'Please re-enter your current password to confirm this security change.' },
        { status: 403, headers: RECOVERY_HEADERS }
      );
    }
    const user = await db.user.findUnique({
      where: { id: session.id },
      select: { passwordHash: true, email: true },
    });
    if (!user?.passwordHash || !(await comparePassword(currentPassword, user.passwordHash))) {
      await appendAuthAudit({
        action: 'recovery_token_stepup_failed',
        actorEmail: session.email,
        ipAddress: getClientIp(req),
      });
      return NextResponse.json(
        { error: 'Current password is incorrect.' },
        { status: 403, headers: RECOVERY_HEADERS }
      );
    }
  }

  let verifierHex = '';
  if (typeof body.verifierHex === 'string' && /^[a-f0-9]{64}$/i.test(body.verifierHex.trim())) {
    verifierHex = body.verifierHex.trim().toLowerCase();
  } else if (typeof body.recoveryToken === 'string') {
    const check = validateRecoveryTokenChecksum(body.recoveryToken);
    if (!check.valid) {
      return NextResponse.json({ error: check.error || 'Invalid recovery token format.' }, { status: 400, headers: RECOVERY_HEADERS });
    }
    verifierHex = await deriveServerVerifier(check.normalized);
  } else {
    return NextResponse.json(
      { error: 'A valid HKDF verifier hash is required.' },
      { status: 400, headers: RECOVERY_HEADERS }
    );
  }

  const { hash, salt } = await hashServerVerifier(verifierHex);
  const saved = await db.recoveryToken.upsert({
    where: { userId: session.id },
    create: { userId: session.id, verifierHash: hash, salt },
    update: { verifierHash: hash, salt },
    select: { createdAt: true, lastUsedAt: true, updatedAt: true },
  });

  await appendAuthAudit({
    action: existing ? 'recovery_token_regenerated' : 'recovery_token_generated',
    actorEmail: session.email,
    ipAddress: getClientIp(req),
  });

  if (existing) {
    await sendAuthEmail({
      to: session.email,
      subject: 'Your Thittam Recovery Token was regenerated',
      text: `Your Recovery Token was just regenerated. Any older printed or saved copies stopped working immediately. If you did not do this, sign in and change your password right away at ${getAppBaseUrl(req)}/login.`,
    }).catch(() => {});
  }

  return NextResponse.json(
    {
      success: true,
      exists: true,
      regenerated: Boolean(existing),
      createdAt: saved.createdAt,
      lastUsedAt: saved.lastUsedAt,
      updatedAt: saved.updatedAt,
    },
    { headers: RECOVERY_HEADERS }
  );
}
