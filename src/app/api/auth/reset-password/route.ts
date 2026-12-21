import { NextResponse } from 'next/server';
import { getAuthSession, hashPassword, comparePassword, revokeUserSessions } from '@/lib/auth';
import { db } from '@/lib/db';
import { validatePasswordStrength, SECURITY_HEADERS } from '@/lib/security';
import { applyRateLimit } from '@/lib/rateLimit';

export async function POST(req: Request) {
  try {
    const rateLimit = applyRateLimit(req, { maxHits: 10, windowMs: 60 * 1000, keyPrefix: 'auth_reset_password' });
    if (!rateLimit.isAllowed) return rateLimit.response!;

    const session = await getAuthSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
    }

    const body = await req.json().catch(() => ({}));
    const { newPassword, currentPassword } = body;

    const strengthCheck = validatePasswordStrength(newPassword);
    if (!strengthCheck.isValid) {
      return NextResponse.json(
        { error: strengthCheck.error },
        { status: 400, headers: SECURITY_HEADERS }
      );
    }

    const userRecord = await db.user.findUnique({
      where: { id: session.id },
      select: { id: true, passwordHash: true, mustResetPassword: true },
    });
    if (!userRecord) {
      return NextResponse.json({ error: 'User not found' }, { status: 404, headers: SECURITY_HEADERS });
    }

    // Require currentPassword when changing password voluntarily (not first-login forced reset)
    if (!userRecord.mustResetPassword) {
      if (typeof currentPassword !== 'string' || !currentPassword) {
        return NextResponse.json(
          { error: 'Current password is required to set a new password.' },
          { status: 400, headers: SECURITY_HEADERS }
        );
      }
      const matchesCurrent = await comparePassword(currentPassword, userRecord.passwordHash);
      if (!matchesCurrent) {
        return NextResponse.json(
          { error: 'Current password is incorrect.' },
          { status: 401, headers: SECURITY_HEADERS }
        );
      }
    }

    // Prevent reusing the existing password
    const isSameAsOld = await comparePassword(newPassword, userRecord.passwordHash);
    if (isSameAsOld) {
      return NextResponse.json(
        { error: 'New password must be different from your current password.' },
        { status: 400, headers: SECURITY_HEADERS }
      );
    }

    const passwordHash = await hashPassword(newPassword);

    await db.user.update({
      where: { id: session.id },
      data: {
        passwordHash,
        mustResetPassword: false,
        failedLoginAttempts: 0,
        lockoutUntil: null,
      },
    });

    await db.activityLog.create({
      data: {
        entityType: 'user',
        entityId: session.id,
        action: 'password_reset_success',
        actorId: session.id,
      },
    }).catch(() => {});

    // Revoke all sessions on password change
    await revokeUserSessions(session.id);

    return NextResponse.json({ success: true }, { headers: SECURITY_HEADERS });
  } catch (error) {
    console.error('Password reset error:', error);
    return NextResponse.json({ error: 'Failed to update password' }, { status: 500, headers: SECURITY_HEADERS });
  }
}
