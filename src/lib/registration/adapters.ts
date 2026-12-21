import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth';
import { appendAuthAudit } from './audit';
import { getAppBaseUrl, sendAuthEmail } from './mailer';
import {
  compareTokenHashes,
  createOneTimeToken,
  hashToken,
  isDisposableEmail,
  isEmailAllowedByAllowlist,
  isPasswordBreachedHibp,
  normalizeAndValidateEmail,
  validateSignupPassword,
} from './security';
import { getRegistrationSettings } from './settings';

export type BackendAdapterKind = 'sqlite' | 'postgresql' | 'mysql' | 'prisma' | 'supabase' | 'firebase' | 'custom-rest' | 'custom-graphql';

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  inviteToken?: string;
  termsAccepted: boolean;
  privacyAccepted: boolean;
  ipAddress?: string;
  baseUrl?: string;
}

export interface RegisterOutput {
  accepted: boolean;
  status: 'PENDING_VERIFICATION' | 'PENDING_APPROVAL' | 'REJECTED';
  message: string;
  httpStatus: number;
}

export interface VerifyEmailOutput {
  ok: boolean;
  httpStatus: number;
  message: string;
  approvalStatus?: 'APPROVED' | 'PENDING' | 'REJECTED';
  userId?: string;
}

export interface ConsumeInviteInput {
  rawToken: string;
  name: string;
  password: string;
  termsAccepted: boolean;
  privacyAccepted: boolean;
  ipAddress?: string;
  baseUrl?: string;
}

export interface ConsumeInviteOutput {
  ok: boolean;
  httpStatus: number;
  message: string;
  userId?: string;
}

export interface ResendVerificationOutput {
  accepted: boolean;
  httpStatus: number;
  message: string;
}

export interface RegistrationBackendAdapter {
  readonly kind: BackendAdapterKind;
  register(input: RegisterInput): Promise<RegisterOutput>;
  verifyEmail(rawToken: string, ipAddress?: string): Promise<VerifyEmailOutput>;
  consumeInvite(input: ConsumeInviteInput): Promise<ConsumeInviteOutput>;
  resendVerification(email: string, ipAddress?: string, baseUrl?: string): Promise<ResendVerificationOutput>;
}

const GENERIC_SIGNUP_MESSAGE =
  'If the email is eligible for registration, we have sent a verification link. Please check your inbox.';
const GENERIC_RESEND_MESSAGE =
  'If an unverified account matches that email, a fresh verification link has been sent.';

/**
 * Primary Prisma adapter supporting SQLite, PostgreSQL, and MySQL seamlessly.
 */
export class PrismaRegistrationAdapter implements RegistrationBackendAdapter {
  readonly kind: BackendAdapterKind;

  constructor(kind: 'prisma' | 'sqlite' | 'postgresql' | 'mysql' = 'prisma') {
    this.kind = kind;
  }

  async register(input: RegisterInput): Promise<RegisterOutput> {
    if (!input.termsAccepted || !input.privacyAccepted) {
      return { accepted: false, status: 'REJECTED', httpStatus: 400, message: 'You must accept the Terms of Service and Privacy Policy.' };
    }

    const settings = await getRegistrationSettings();
    const normalized = normalizeAndValidateEmail(input.email, { allowPlusAlias: settings.allowPlusAlias });
    if (!normalized.valid) {
      return { accepted: false, status: 'REJECTED', httpStatus: 400, message: normalized.error || 'Invalid email address.' };
    }

    if (isDisposableEmail(normalized.domain, settings.disposableBlocklist)) {
      return { accepted: false, status: 'REJECTED', httpStatus: 400, message: 'Disposable email addresses are not permitted.' };
    }

    const pwCheck = validateSignupPassword(input.password);
    if (!pwCheck.isValid) {
      return { accepted: false, status: 'REJECTED', httpStatus: 400, message: pwCheck.error || 'Password does not meet security requirements.' };
    }

    if (await isPasswordBreachedHibp(input.password)) {
      return { accepted: false, status: 'REJECTED', httpStatus: 400, message: 'This password appears in known breach datasets. Please choose a different passphrase.' };
    }

    const cleanName = String(input.name || '').trim().slice(0, 120);
    if (cleanName.length < 2) {
      return { accepted: false, status: 'REJECTED', httpStatus: 400, message: 'Please provide your full name.' };
    }

    // Mode enforcement (strictly server-side)
    if (settings.registrationMode === 'invite-only') {
      if (!input.inviteToken) {
        return { accepted: false, status: 'REJECTED', httpStatus: 403, message: 'Registration is invite-only. A valid invite token is required.' };
      }
      const consumed = await this.consumeInvite({
        rawToken: input.inviteToken,
        name: cleanName,
        password: input.password,
        termsAccepted: input.termsAccepted,
        privacyAccepted: input.privacyAccepted,
        ipAddress: input.ipAddress,
        baseUrl: input.baseUrl,
      });
      return {
        accepted: consumed.ok,
        status: consumed.ok ? 'PENDING_VERIFICATION' : 'REJECTED',
        httpStatus: consumed.httpStatus,
        message: consumed.message,
      };
    }

    if (settings.registrationMode === 'allowlist') {
      const allowed = isEmailAllowedByAllowlist(normalized, settings.allowlistDomains, settings.allowlistEmails);
      if (!allowed) {
        // Anti-enumeration generic denial for disallowed registrations
        return { accepted: false, status: 'REJECTED', httpStatus: 403, message: 'Registration is restricted to approved email domains or addresses.' };
      }
    }

    // Anti-enumeration: check if account already exists, return identical 202 response
    const existing = await db.user.findUnique({
      where: { email: normalized.email },
      select: { id: true, emailVerified: true },
    });
    if (existing) {
      if (!existing.emailVerified) {
        await this.resendVerification(normalized.email, input.ipAddress, input.baseUrl);
      }
      return {
        accepted: true,
        status: 'PENDING_VERIFICATION',
        httpStatus: 202,
        message: GENERIC_SIGNUP_MESSAGE,
      };
    }

    const passwordHash = await hashPassword(input.password);
    const now = new Date();
    const { rawToken, tokenHash, expiresAt } = createOneTimeToken();
    const approvalStatus = settings.registrationMode === 'open' && settings.requireManualApproval ? 'PENDING' : 'APPROVED';
    const registrationMethod = settings.registrationMode === 'allowlist' ? 'ALLOWLIST' : 'OPEN';

    try {
      await db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            name: cleanName,
            email: normalized.email,
            passwordHash,
            mustResetPassword: false,
            // Mass-assignment protection: NEVER take role/workspace/isAdmin from client
            role: 'VIEWER',
            weeklyCapacityHours: 0,
            isActive: true,
            emailVerified: false,
            approvalStatus,
            termsAcceptedAt: now,
            privacyAcceptedAt: now,
            registrationMethod,
          },
          select: { id: true },
        });

        await tx.emailVerificationToken.create({
          data: {
            tokenHash,
            userId: user.id,
            expiresAt,
          },
        });
      });
    } catch (err: any) {
      // Handle concurrent duplicate registration race gracefully with identical response
      if (err?.code === 'P2002') {
        return { accepted: true, status: 'PENDING_VERIFICATION', httpStatus: 202, message: GENERIC_SIGNUP_MESSAGE };
      }
      throw err;
    }

    await appendAuthAudit({
      action: 'signup',
      actorEmail: normalized.email,
      targetEmail: normalized.email,
      ipAddress: input.ipAddress,
      meta: { mode: settings.registrationMode, approvalStatus, termsVersion: settings.termsVersion },
    });

    const verifyUrl = `${input.baseUrl || getAppBaseUrl()}/verify-email?token=${encodeURIComponent(rawToken)}`;
    await sendAuthEmail({
      to: normalized.email,
      subject: 'Verify your Thittam PM email address',
      text: `Confirm your email address by visiting:\n\n${verifyUrl}\n\nThis link expires in 24 hours.`,
      actionUrl: verifyUrl,
    });

    return {
      accepted: true,
      status: approvalStatus === 'PENDING' ? 'PENDING_APPROVAL' : 'PENDING_VERIFICATION',
      httpStatus: 202,
      message: GENERIC_SIGNUP_MESSAGE,
    };
  }

  async consumeInvite(input: ConsumeInviteInput): Promise<ConsumeInviteOutput> {
    if (!input.termsAccepted || !input.privacyAccepted) {
      return { ok: false, httpStatus: 400, message: 'You must accept the Terms of Service and Privacy Policy.' };
    }
    if (!input.rawToken || typeof input.rawToken !== 'string' || input.rawToken.trim().length < 16) {
      return { ok: false, httpStatus: 400, message: 'Invalid or expired invite token.' };
    }
    const cleanName = String(input.name || '').trim().slice(0, 120);
    if (cleanName.length < 2) {
      return { ok: false, httpStatus: 400, message: 'Please provide your full name.' };
    }
    const pwCheck = validateSignupPassword(input.password);
    if (!pwCheck.isValid) {
      return { ok: false, httpStatus: 400, message: pwCheck.error || 'Password does not meet security requirements.' };
    }
    if (await isPasswordBreachedHibp(input.password)) {
      return { ok: false, httpStatus: 400, message: 'This password appears in known breach datasets.' };
    }

    const presentedHash = hashToken(input.rawToken.trim());
    const passwordHash = await hashPassword(input.password);
    const now = new Date();
    const verifyTok = createOneTimeToken();

    try {
      const result = await db.$transaction(async (tx) => {
        const invite = await tx.inviteToken.findUnique({ where: { tokenHash: presentedHash } });
        if (!invite || !compareTokenHashes(invite.tokenHash, presentedHash)) {
          return { ok: false as const, status: 400, message: 'Invalid or expired invite token.' };
        }
        if (invite.revokedAt || invite.consumedAt || invite.expiresAt < now) {
          return { ok: false as const, status: 400, message: 'Invalid or expired invite token.' };
        }

        // Atomic single-use claim using conditional updateMany inside transaction
        const claim = await tx.inviteToken.updateMany({
          where: { id: invite.id, consumedAt: null, revokedAt: null },
          data: { consumedAt: now },
        });
        if (claim.count !== 1) {
          return { ok: false as const, status: 400, message: 'Invite token has already been used.' };
        }

        const existingUser = await tx.user.findUnique({ where: { email: invite.email }, select: { id: true } });
        if (existingUser) {
          return { ok: false as const, status: 409, message: 'An account already exists for this invite.' };
        }

        const user = await tx.user.create({
          data: {
            name: cleanName,
            email: invite.email,
            passwordHash,
            mustResetPassword: false,
            role: invite.role || 'VIEWER', // Server-assigned from admin invite, never client-supplied
            departmentId: invite.departmentId,
            weeklyCapacityHours: invite.role === 'VIEWER' || invite.role === 'CLIENT' ? 0 : 40,
            isActive: true,
            emailVerified: false,
            approvalStatus: 'APPROVED',
            termsAcceptedAt: now,
            privacyAcceptedAt: now,
            registrationMethod: 'INVITE',
          },
          select: { id: true, email: true },
        });

        await tx.emailVerificationToken.create({
          data: {
            tokenHash: verifyTok.tokenHash,
            userId: user.id,
            expiresAt: verifyTok.expiresAt,
          },
        });

        return { ok: true as const, status: 201, message: 'Account created. Please verify your email to activate.', userId: user.id, email: user.email };
      });

      if (!result.ok) {
        return { ok: false, httpStatus: result.status, message: result.message };
      }

      await appendAuthAudit({
        action: 'invite_consumed',
        actorEmail: result.email,
        targetEmail: result.email,
        ipAddress: input.ipAddress,
      });

      const verifyUrl = `${input.baseUrl || getAppBaseUrl()}/verify-email?token=${encodeURIComponent(verifyTok.rawToken)}`;
      await sendAuthEmail({
        to: result.email,
        subject: 'Verify your Thittam PM email address',
        text: `Confirm your email address by visiting:\n\n${verifyUrl}\n\nThis link expires in 24 hours.`,
        actionUrl: verifyUrl,
      });

      return { ok: true, httpStatus: 201, message: result.message, userId: result.userId };
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return { ok: false, httpStatus: 409, message: 'An account already exists for this invite.' };
      }
      throw err;
    }
  }

  async verifyEmail(rawToken: string, ipAddress?: string): Promise<VerifyEmailOutput> {
    if (!rawToken || typeof rawToken !== 'string' || rawToken.trim().length < 16) {
      return { ok: false, httpStatus: 400, message: 'Invalid or expired verification link.' };
    }

    const presentedHash = hashToken(rawToken.trim());
    const now = new Date();

    const result = await db.$transaction(async (tx) => {
      const record = await tx.emailVerificationToken.findUnique({
        where: { tokenHash: presentedHash },
        include: { user: { select: { id: true, email: true, approvalStatus: true } } },
      });
      if (!record || !compareTokenHashes(record.tokenHash, presentedHash)) {
        return { ok: false as const, status: 400, message: 'Invalid or expired verification link.' };
      }
      if (record.consumedAt || record.expiresAt < now) {
        return { ok: false as const, status: 400, message: 'Invalid or expired verification link.' };
      }

      const claim = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (claim.count !== 1) {
        return { ok: false as const, status: 400, message: 'Verification link has already been used.' };
      }

      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerified: true },
      });

      return {
        ok: true as const,
        status: 200,
        userId: record.user.id,
        email: record.user.email,
        approvalStatus: record.user.approvalStatus as 'APPROVED' | 'PENDING' | 'REJECTED',
      };
    });

    if (!result.ok) {
      return { ok: false, httpStatus: result.status, message: result.message };
    }

    await appendAuthAudit({
      action: 'email_verified',
      actorEmail: result.email,
      targetEmail: result.email,
      ipAddress,
      meta: { approvalStatus: result.approvalStatus },
    });

    return {
      ok: true,
      httpStatus: 200,
      userId: result.userId,
      approvalStatus: result.approvalStatus,
      message: result.approvalStatus === 'PENDING'
        ? 'Email verified! Your account is awaiting administrator approval.'
        : 'Email verified successfully. You may now sign in.',
    };
  }

  async resendVerification(email: string, _ipAddress?: string, baseUrl?: string): Promise<ResendVerificationOutput> {
    const settings = await getRegistrationSettings();
    const normalized = normalizeAndValidateEmail(email, { allowPlusAlias: settings.allowPlusAlias });
    if (!normalized.valid) {
      return { accepted: true, httpStatus: 200, message: GENERIC_RESEND_MESSAGE };
    }

    const user = await db.user.findUnique({
      where: { email: normalized.email },
      select: { id: true, email: true, emailVerified: true, isActive: true },
    });
    if (!user || !user.isActive || user.emailVerified) {
      return { accepted: true, httpStatus: 200, message: GENERIC_RESEND_MESSAGE };
    }

    const { rawToken, tokenHash, expiresAt } = createOneTimeToken();
    await db.emailVerificationToken.create({
      data: { tokenHash, userId: user.id, expiresAt },
    });

    const verifyUrl = `${baseUrl || getAppBaseUrl()}/verify-email?token=${encodeURIComponent(rawToken)}`;
    await sendAuthEmail({
      to: user.email,
      subject: 'Verify your Thittam PM email address',
      text: `Confirm your email address by visiting:\n\n${verifyUrl}\n\nThis link expires in 24 hours.`,
      actionUrl: verifyUrl,
    });

    return { accepted: true, httpStatus: 200, message: GENERIC_RESEND_MESSAGE };
  }
}

/**
 * Supabase GoTrue REST Adapter (BYO Supabase backend).
 */
export class SupabaseRegistrationAdapter implements RegistrationBackendAdapter {
  readonly kind: BackendAdapterKind = 'supabase';
  private baseUrl: string;
  private anonKey: string;

  constructor(baseUrl = process.env.SUPABASE_URL || '', anonKey = process.env.SUPABASE_ANON_KEY || '') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.anonKey = anonKey;
  }

  private assertConfigured() {
    if (!this.baseUrl || !this.anonKey) {
      throw new Error('Supabase adapter requires SUPABASE_URL and SUPABASE_ANON_KEY.');
    }
  }

  async register(input: RegisterInput): Promise<RegisterOutput> {
    this.assertConfigured();
    const res = await fetch(`${this.baseUrl}/auth/v1/signup`, {
      method: 'POST',
      headers: { apikey: this.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: input.email.trim().toLowerCase(), password: input.password, data: { name: input.name } }),
    });
    if (!res.ok) return { accepted: false, status: 'REJECTED', httpStatus: res.status, message: GENERIC_SIGNUP_MESSAGE };
    return { accepted: true, status: 'PENDING_VERIFICATION', httpStatus: 202, message: GENERIC_SIGNUP_MESSAGE };
  }

  async verifyEmail(rawToken: string): Promise<VerifyEmailOutput> {
    this.assertConfigured();
    const res = await fetch(`${this.baseUrl}/auth/v1/verify`, {
      method: 'POST',
      headers: { apikey: this.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'signup', token_hash: rawToken }),
    });
    return { ok: res.ok, httpStatus: res.status, message: res.ok ? 'Email verified.' : 'Invalid or expired verification link.' };
  }

  async consumeInvite(input: ConsumeInviteInput): Promise<ConsumeInviteOutput> {
    const res = await this.verifyEmail(input.rawToken);
    return { ok: res.ok, httpStatus: res.httpStatus, message: res.message };
  }

  async resendVerification(email: string): Promise<ResendVerificationOutput> {
    this.assertConfigured();
    await fetch(`${this.baseUrl}/auth/v1/resend`, {
      method: 'POST',
      headers: { apikey: this.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'signup', email: email.trim().toLowerCase() }),
    });
    return { accepted: true, httpStatus: 200, message: GENERIC_RESEND_MESSAGE };
  }
}

/**
 * Firebase Identity Toolkit REST Adapter (BYO Firebase Auth backend).
 */
export class FirebaseRegistrationAdapter implements RegistrationBackendAdapter {
  readonly kind: BackendAdapterKind = 'firebase';
  private apiKey: string;

  constructor(apiKey = process.env.FIREBASE_WEB_API_KEY || '') {
    this.apiKey = apiKey;
  }

  private assertConfigured() {
    if (!this.apiKey) throw new Error('Firebase adapter requires FIREBASE_WEB_API_KEY.');
  }

  async register(input: RegisterInput): Promise<RegisterOutput> {
    this.assertConfigured();
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(this.apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: input.email.trim().toLowerCase(), password: input.password, returnSecureToken: false }),
    });
    if (!res.ok) return { accepted: false, status: 'REJECTED', httpStatus: res.status, message: GENERIC_SIGNUP_MESSAGE };
    return { accepted: true, status: 'PENDING_VERIFICATION', httpStatus: 202, message: GENERIC_SIGNUP_MESSAGE };
  }

  async verifyEmail(rawToken: string): Promise<VerifyEmailOutput> {
    this.assertConfigured();
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:update?key=${encodeURIComponent(this.apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oobCode: rawToken }),
    });
    return { ok: res.ok, httpStatus: res.status, message: res.ok ? 'Email verified.' : 'Invalid or expired verification link.' };
  }

  async consumeInvite(input: ConsumeInviteInput): Promise<ConsumeInviteOutput> {
    const res = await this.verifyEmail(input.rawToken);
    return { ok: res.ok, httpStatus: res.httpStatus, message: res.message };
  }

  async resendVerification(_email: string): Promise<ResendVerificationOutput> {
    this.assertConfigured();
    return { accepted: true, httpStatus: 200, message: GENERIC_RESEND_MESSAGE };
  }
}

/**
 * Custom REST Adapter matching docs/openapi-registration.yaml.
 */
export class CustomRestRegistrationAdapter implements RegistrationBackendAdapter {
  readonly kind: BackendAdapterKind = 'custom-rest';
  private baseUrl: string;
  private token: string;

  constructor(baseUrl = process.env.CUSTOM_AUTH_API_URL || '', token = process.env.CUSTOM_AUTH_API_TOKEN || '') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.token = token;
  }

  private headers() {
    return {
      'Content-Type': 'application/json',
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
    };
  }

  async register(input: RegisterInput): Promise<RegisterOutput> {
    if (!this.baseUrl) throw new Error('Custom REST adapter requires CUSTOM_AUTH_API_URL.');
    const res = await fetch(`${this.baseUrl}/auth/register`, { method: 'POST', headers: this.headers(), body: JSON.stringify(input) });
    const data = await res.json().catch(() => ({}));
    return { accepted: res.ok, status: data.status || (res.ok ? 'PENDING_VERIFICATION' : 'REJECTED'), httpStatus: res.status, message: data.message || GENERIC_SIGNUP_MESSAGE };
  }

  async verifyEmail(rawToken: string): Promise<VerifyEmailOutput> {
    if (!this.baseUrl) throw new Error('Custom REST adapter requires CUSTOM_AUTH_API_URL.');
    const res = await fetch(`${this.baseUrl}/auth/verify-email`, { method: 'POST', headers: this.headers(), body: JSON.stringify({ token: rawToken }) });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, httpStatus: res.status, message: data.message || (res.ok ? 'Verified.' : 'Invalid token.') };
  }

  async consumeInvite(input: ConsumeInviteInput): Promise<ConsumeInviteOutput> {
    if (!this.baseUrl) throw new Error('Custom REST adapter requires CUSTOM_AUTH_API_URL.');
    const res = await fetch(`${this.baseUrl}/auth/consume-invite`, { method: 'POST', headers: this.headers(), body: JSON.stringify(input) });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, httpStatus: res.status, message: data.message || (res.ok ? 'Invite consumed.' : 'Invalid invite.') };
  }

  async resendVerification(email: string): Promise<ResendVerificationOutput> {
    if (!this.baseUrl) throw new Error('Custom REST adapter requires CUSTOM_AUTH_API_URL.');
    const res = await fetch(`${this.baseUrl}/auth/resend-verification`, { method: 'POST', headers: this.headers(), body: JSON.stringify({ email }) });
    return { accepted: res.ok, httpStatus: res.status, message: GENERIC_RESEND_MESSAGE };
  }
}

/**
 * Custom GraphQL Adapter for BYO GraphQL auth backends.
 */
export class CustomGraphQLRegistrationAdapter implements RegistrationBackendAdapter {
  readonly kind: BackendAdapterKind = 'custom-graphql';
  private endpoint: string;
  private token: string;

  constructor(endpoint = process.env.CUSTOM_GRAPHQL_URL || '', token = process.env.CUSTOM_AUTH_API_TOKEN || '') {
    this.endpoint = endpoint;
    this.token = token;
  }

  private async exec(query: string, variables: Record<string, unknown>) {
    if (!this.endpoint) throw new Error('Custom GraphQL adapter requires CUSTOM_GRAPHQL_URL.');
    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
      body: JSON.stringify({ query, variables }),
    });
    return { ok: res.ok, status: res.status, json: await res.json().catch(() => ({})) };
  }

  async register(input: RegisterInput): Promise<RegisterOutput> {
    const r = await this.exec(`mutation Register($input: RegisterInput!) { register(input: $input) { accepted status message } }`, { input });
    return { accepted: r.ok && !r.json.errors, status: r.json?.data?.register?.status || 'PENDING_VERIFICATION', httpStatus: r.status, message: r.json?.data?.register?.message || GENERIC_SIGNUP_MESSAGE };
  }

  async verifyEmail(rawToken: string): Promise<VerifyEmailOutput> {
    const r = await this.exec(`mutation VerifyEmail($token: String!) { verifyEmail(token: $token) { ok message } }`, { token: rawToken });
    return { ok: Boolean(r.ok && r.json?.data?.verifyEmail?.ok), httpStatus: r.status, message: r.json?.data?.verifyEmail?.message || 'Verification processed.' };
  }

  async consumeInvite(input: ConsumeInviteInput): Promise<ConsumeInviteOutput> {
    const r = await this.exec(`mutation ConsumeInvite($input: ConsumeInviteInput!) { consumeInvite(input: $input) { ok message } }`, { input });
    return { ok: Boolean(r.ok && r.json?.data?.consumeInvite?.ok), httpStatus: r.status, message: r.json?.data?.consumeInvite?.message || 'Invite processed.' };
  }

  async resendVerification(email: string): Promise<ResendVerificationOutput> {
    const r = await this.exec(`mutation Resend($email: String!) { resendVerification(email: $email) { accepted message } }`, { email });
    return { accepted: r.ok && !r.json.errors, httpStatus: r.status, message: GENERIC_RESEND_MESSAGE };
  }
}

export function getRegistrationAdapter(kind?: string): RegistrationBackendAdapter {
  const selected = (kind || process.env.AUTH_BACKEND_ADAPTER || 'prisma').toLowerCase();
  switch (selected) {
    case 'supabase':
      return new SupabaseRegistrationAdapter();
    case 'firebase':
      return new FirebaseRegistrationAdapter();
    case 'custom-rest':
      return new CustomRestRegistrationAdapter();
    case 'custom-graphql':
      return new CustomGraphQLRegistrationAdapter();
    case 'sqlite':
    case 'postgresql':
    case 'mysql':
      return new PrismaRegistrationAdapter(selected);
    default:
      return new PrismaRegistrationAdapter('prisma');
  }
}
