import { NextResponse } from 'next/server';
import { comparePassword, getAuthSession, hashPassword } from '@/lib/auth';
import { db } from '@/lib/db';
import { appendAuthAudit } from '@/lib/registration/audit';
import { sendAuthEmail, getAppBaseUrl } from '@/lib/registration/mailer';
import {
  constantTimeHexEqual,
  deriveServerVerifier,
  hashServerVerifier,
  validateRecoveryTokenChecksum,
} from '@/lib/registration/recoveryToken';
import {
  createOneTimeToken,
  ensureMinResponseTime,
  isPasswordBreachedHibp,
  normalizeAndValidateEmail,
  validateSignupPassword,
} from '@/lib/registration/security';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS, safeJsonParse } from '@/lib/security';

const RECOVERY_HEADERS = {
  ...SECURITY_HEADERS,
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

const GENERIC_FAIL_MSG = 'We could not verify that email and Recovery Token. Double-check both and try again.';

async function getRecoveryPolicy(): Promise<'token-only' | 'token-and-email'> {
  const row = await db.activityLog.findFirst({
    where: { entityType: 'enterprise_settings', entityId: 'default' },
    orderBy: { createdAt: 'desc' },
    select: { meta: true },
  });
  const parsed = row?.meta ? safeJsonParse<{ recoveryPolicy?: string }>(row.meta, {}) : {};
  const val = parsed.recoveryPolicy || process.env.RECOVERY_POLICY || 'token-only';
  return val === 'token-and-email' ? 'token-and-email' : 'token-only';
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const ip = getClientIp(req);

  const ipRl = applyRateLimit(req, { maxHits: 10, windowMs: 15 * 60 * 1000, keyPrefix: 'forgot_pw_ip' });
  if (!ipRl.isAllowed) return ipRl.response!;

  const body = await req.json().catch(() => ({}));

  // ---- Admin-assisted lost-token reset (step-up re-auth, admin never sees/sets password) ----
  if (body.action === 'admin-assisted-reset') {
    const session = await getAuthSession();
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: RECOVERY_HEADERS });
    if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: RECOVERY_HEADERS });

    const adminPassword = typeof body.adminPassword === 'string' ? body.adminPassword : '';
    const adminRow = await db.user.findUnique({ where: { id: session.id }, select: { passwordHash: true } });
    if (!adminPassword || !adminRow?.passwordHash || !(await comparePassword(adminPassword, adminRow.passwordHash))) {
      return NextResponse.json({ error: 'Please confirm your admin password first.' }, { status: 403, headers: RECOVERY_HEADERS });
    }

    const emailCheck = normalizeAndValidateEmail(body.targetEmail);
    if (!emailCheck.valid) {
      return NextResponse.json({ error: 'Provide a valid user email address.' }, { status: 400, headers: RECOVERY_HEADERS });
    }
    const targetUser = await db.user.findUnique({ where: { email: emailCheck.email }, select: { id: true, email: true } });
    if (targetUser) {
      const { rawToken, tokenHash, expiresAt } = createOneTimeToken();
      await db.emailVerificationToken.create({
        data: { tokenHash, userId: targetUser.id, expiresAt },
      });
      const resetLink = `${getAppBaseUrl(req)}/forgot-password?emailToken=${encodeURIComponent(rawToken)}`;
      await sendAuthEmail({
        to: targetUser.email,
        subject: 'One-time password reset link from your admin',
        text: `Your administrator started a one-time account recovery link for you. It expires in 24 hours and does not reveal your password: ${resetLink}`,
        actionUrl: resetLink,
      });
      await appendAuthAudit({
        action: 'admin_assisted_reset_sent',
        actorEmail: session.email,
        targetEmail: targetUser.email,
        ipAddress: ip,
      });
    }
    await ensureMinResponseTime(startedAt, 240);
    return NextResponse.json(
      { success: true, message: 'If that account exists, a one-time recovery email has been sent.' },
      { headers: RECOVERY_HEADERS }
    );
  }

  // ---- Self-service Recovery Token password reset ----
  const emailCheck = normalizeAndValidateEmail(body.email);
  if (!emailCheck.valid) {
    await ensureMinResponseTime(startedAt, 260);
    return NextResponse.json({ error: GENERIC_FAIL_MSG }, { status: 400, headers: RECOVERY_HEADERS });
  }

  const acctRl = applyRateLimit(req, {
    maxHits: 6,
    windowMs: 15 * 60 * 1000,
    keyPrefix: 'forgot_pw_acct',
    customIdentifier: emailCheck.email,
  });
  if (!acctRl.isAllowed) return acctRl.response!;

  // Validate new password strength before checking user (timing parity)
  const pwCheck = validateSignupPassword(body.newPassword);
  if (!pwCheck.isValid) {
    await ensureMinResponseTime(startedAt, 260);
    return NextResponse.json({ error: pwCheck.error || 'Please choose a stronger password (at least 12 characters).' }, { status: 400, headers: RECOVERY_HEADERS });
  }

  if (await isPasswordBreachedHibp(String(body.newPassword))) {
    await ensureMinResponseTime(startedAt, 260);
    return NextResponse.json(
      { error: 'This password has appeared in a public data breach. Please choose a different one.' },
      { status: 400, headers: RECOVERY_HEADERS }
    );
  }

  // Accept client-derived HKDF verifierHex (preferred) or raw recoveryToken (for API/CLI clients)
  let providedVerifierHex = '';
  if (typeof body.verifierHex === 'string' && /^[a-f0-9]{64}$/i.test(body.verifierHex.trim())) {
    providedVerifierHex = body.verifierHex.trim().toLowerCase();
  } else if (typeof body.recoveryToken === 'string') {
    const check = validateRecoveryTokenChecksum(body.recoveryToken);
    if (!check.valid) {
      await ensureMinResponseTime(startedAt, 260);
      return NextResponse.json({ error: check.error || GENERIC_FAIL_MSG }, { status: 400, headers: RECOVERY_HEADERS });
    }
    providedVerifierHex = await deriveServerVerifier(check.normalized);
  } else {
    await ensureMinResponseTime(startedAt, 260);
    return NextResponse.json({ error: GENERIC_FAIL_MSG }, { status: 400, headers: RECOVERY_HEADERS });
  }

  // Require client-computed verifier hash for the replacement token
  let nextVerifierHex = '';
  if (typeof body.newVerifierHex === 'string' && /^[a-f0-9]{64}$/i.test(body.newVerifierHex.trim())) {
    nextVerifierHex = body.newVerifierHex.trim().toLowerCase();
  } else if (typeof body.newRecoveryToken === 'string') {
    const check = validateRecoveryTokenChecksum(body.newRecoveryToken);
    if (check.valid) nextVerifierHex = await deriveServerVerifier(check.normalized);
  }
  if (!nextVerifierHex) {
    await ensureMinResponseTime(startedAt, 260);
    return NextResponse.json(
      { error: 'Replacement Recovery Token verifier is required to complete rotation.' },
      { status: 400, headers: RECOVERY_HEADERS }
    );
  }

  const user = await db.user.findUnique({
    where: { email: emailCheck.email },
    select: {
      id: true,
      email: true,
      isActive: true,
      failedLoginAttempts: true,
      lockoutUntil: true,
      recoveryToken: { select: { id: true, verifierHash: true, salt: true } },
    },
  });

  if (!user || !user.isActive || !user.recoveryToken) {
    await appendAuthAudit({
      action: 'recovery_token_reset_failed',
      actorEmail: emailCheck.email,
      ipAddress: ip,
      meta: { reason: 'not_found_or_unset' },
    }).catch(() => {});
    await ensureMinResponseTime(startedAt, 260);
    return NextResponse.json({ error: GENERIC_FAIL_MSG }, { status: 400, headers: RECOVERY_HEADERS });
  }

  // Enforce lockout window if active
  if (user.lockoutUntil && user.lockoutUntil > new Date()) {
    await ensureMinResponseTime(startedAt, 260);
    return NextResponse.json(
      { error: 'Too many failed attempts. Please wait a few minutes before trying again.' },
      { status: 429, headers: RECOVERY_HEADERS }
    );
  }

  const policy = await getRecoveryPolicy();
  if (policy === 'token-and-email') {
    const emailToken = typeof body.emailResetToken === 'string' ? body.emailResetToken.trim() : '';
    if (!emailToken) {
      const { rawToken, tokenHash, expiresAt } = createOneTimeToken();
      await db.emailVerificationToken.create({ data: { tokenHash, userId: user.id, expiresAt } });
      const link = `${getAppBaseUrl(req)}/forgot-password?emailToken=${encodeURIComponent(rawToken)}`;
      await sendAuthEmail({
        to: user.email,
        subject: 'Confirm your Thittam password reset',
        text: `Your organization requires both your Recovery Token and an email confirmation link. Open this link to continue: ${link}`,
        actionUrl: link,
      });
      await ensureMinResponseTime(startedAt, 260);
      return NextResponse.json(
        {
          needsEmailConfirmation: true,
          message: 'Your workspace requires email confirmation too. Check your inbox for a one-time link.',
        },
        { status: 202, headers: RECOVERY_HEADERS }
      );
    }
    const { hashToken } = await import('@/lib/registration/security');
    const hashedEmailToken = hashToken(emailToken);
    const validEmailTok = await db.emailVerificationToken.findFirst({
      where: {
        tokenHash: hashedEmailToken,
        userId: user.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (!validEmailTok) {
      await ensureMinResponseTime(startedAt, 260);
      return NextResponse.json({ error: 'The email confirmation link is invalid or has expired.' }, { status: 400, headers: RECOVERY_HEADERS });
    }
    await db.emailVerificationToken.update({
      where: { id: validEmailTok.id },
      data: { consumedAt: new Date() },
    });
  }

  // Constant-time comparison of salted SHA-256(HKDF server verifier)
  const { hash: candidateHash } = await hashServerVerifier(providedVerifierHex, user.recoveryToken.salt);
  if (!constantTimeHexEqual(candidateHash, user.recoveryToken.verifierHash)) {
    const nextAttempts = user.failedLoginAttempts + 1;
    const lockUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
    await db.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: nextAttempts, lockoutUntil: lockUntil },
    }).catch(() => {});
    await appendAuthAudit({
      action: 'recovery_token_reset_failed',
      actorEmail: user.email,
      ipAddress: ip,
      meta: { reason: 'verifier_mismatch' },
    }).catch(() => {});
    await ensureMinResponseTime(startedAt, 260);
    return NextResponse.json({ error: GENERIC_FAIL_MSG }, { status: 400, headers: RECOVERY_HEADERS });
  }

  const newHash = await hashPassword(String(body.newPassword));
  const rotated = await hashServerVerifier(nextVerifierHex);
  const now = new Date();

  // Atomic single-use consume + rotate to new Recovery Token + revoke ALL sessions
  await db.$transaction(async (tx) => {
    const updatedToken = await tx.recoveryToken.updateMany({
      where: { userId: user.id, verifierHash: user.recoveryToken!.verifierHash },
      data: { verifierHash: rotated.hash, salt: rotated.salt, lastUsedAt: now },
    });
    if (updatedToken.count !== 1) {
      throw new Error('RECOVERY_TOKEN_ALREADY_CONSUMED');
    }
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        mustResetPassword: false,
        failedLoginAttempts: 0,
        lockoutUntil: null,
      },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
  });

  await appendAuthAudit({
    action: 'recovery_token_used',
    actorEmail: user.email,
    ipAddress: ip,
    meta: { sessionsRevoked: true, policy },
  });

  await sendAuthEmail({
    to: user.email,
    subject: 'Your Thittam password was changed',
    text: `Your password was just reset using your Recovery Token, and all older signed-in devices were logged out. Your old Recovery Token no longer works. If you did not make this change, contact your administrator immediately.`,
  }).catch(() => {});

  await ensureMinResponseTime(startedAt, 260);
  return NextResponse.json(
    {
      success: true,
      message: 'Password updated, all older sessions signed out, and your Recovery Token has been replaced.',
    },
    { headers: RECOVERY_HEADERS }
  );
}
