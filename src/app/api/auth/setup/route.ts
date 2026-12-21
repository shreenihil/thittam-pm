import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { createServerSession, hashPassword } from '@/lib/auth';
import { appendAuthAudit } from '@/lib/registration/audit';
import {
  isPasswordBreachedHibp,
  normalizeAndValidateEmail,
  pickAllowlistedFields,
  validateSignupPassword,
} from '@/lib/registration/security';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { CSRF_COOKIE_NAME, generateCryptographicToken, SECURITY_HEADERS } from '@/lib/security';

/**
 * Atomic First-Run Owner Setup Wizard.
 * Works ONLY when zero users exist in the database.
 * Once any user exists, permanently returns 403 Forbidden.
 */
export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 10, windowMs: 60 * 1000, keyPrefix: 'owner_setup' });
  if (!rl.isAllowed) return rl.response!;

  // Fast pre-check before hashing
  const existingCount = await db.user.count();
  if (existingCount > 0) {
    return NextResponse.json({ error: 'Setup has already been completed.' }, { status: 403, headers: SECURITY_HEADERS });
  }

  const rawBody = await req.json().catch(() => ({}));
  const body = pickAllowlistedFields<{
    name: string;
    email: string;
    password: string;
    termsAccepted: boolean;
    privacyAccepted: boolean;
  }>(rawBody, ['name', 'email', 'password', 'termsAccepted', 'privacyAccepted']);

  if (!body.termsAccepted || !body.privacyAccepted) {
    return NextResponse.json({ error: 'You must accept the Terms of Service and Privacy Policy.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const cleanName = String(body.name || '').trim().slice(0, 120);
  if (cleanName.length < 2) {
    return NextResponse.json({ error: 'Please enter the owner name.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const normalized = normalizeAndValidateEmail(body.email, { allowPlusAlias: true });
  if (!normalized.valid) {
    return NextResponse.json({ error: normalized.error || 'Invalid email address.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const pwCheck = validateSignupPassword(body.password);
  if (!pwCheck.isValid) {
    return NextResponse.json({ error: pwCheck.error }, { status: 400, headers: SECURITY_HEADERS });
  }
  if (await isPasswordBreachedHibp(body.password!)) {
    return NextResponse.json({ error: 'Password appears in breach datasets.' }, { status: 400, headers: SECURITY_HEADERS });
  }

  const passwordHash = await hashPassword(body.password!);
  const now = new Date();
  const ip = getClientIp(req);

  try {
    const owner = await db.$transaction(async (tx) => {
      // Atomic race guard inside transaction: abort if any user was created concurrently
      const count = await tx.user.count();
      if (count > 0) {
        return null;
      }
      let mgmtDept = await tx.department.findUnique({ where: { name: 'Management' } });
      if (!mgmtDept) {
        mgmtDept = await tx.department.create({
          data: {
            name: 'Management',
            description: 'Executive & Administrative Management Department',
            isSystem: true,
          },
        });
      }
      return tx.user.create({
        data: {
          name: cleanName,
          email: normalized.email,
          passwordHash,
          mustResetPassword: false,
          role: 'ADMIN',
          designation: 'Workspace Owner',
          departmentId: mgmtDept.id,
          weeklyCapacityHours: 40,
          isActive: true,
          emailVerified: true,
          approvalStatus: 'APPROVED',
          termsAcceptedAt: now,
          privacyAcceptedAt: now,
          registrationMethod: 'OWNER_SETUP',
        },
        select: { id: true, name: true, email: true, role: true },
      });
    });

    if (!owner) {
      return NextResponse.json({ error: 'Setup has already been completed.' }, { status: 403, headers: SECURITY_HEADERS });
    }

    await appendAuthAudit({
      action: 'owner_setup',
      actorEmail: owner.email,
      targetEmail: owner.email,
      ipAddress: ip,
    });

    await createServerSession(owner.id);
    const csrfToken = generateCryptographicToken();
    const res = NextResponse.json({ success: true, user: owner, csrfToken }, { status: 201, headers: SECURITY_HEADERS });
    res.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
    });
    return res;
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return NextResponse.json({ error: 'Setup has already been completed.' }, { status: 403, headers: SECURITY_HEADERS });
    }
    console.error('Owner setup error:', err?.message);
    return NextResponse.json({ error: 'Failed to initialize workspace owner.' }, { status: 500, headers: SECURITY_HEADERS });
  }
}
