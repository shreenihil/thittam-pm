import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { appendAuthAudit } from '@/lib/registration/audit';
import { validateEnterpriseAccentHue } from '@/lib/theme';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS, safeJsonParse } from '@/lib/security';

export interface EnterpriseSettingsState {
  ssoProvider: 'none' | 'saml' | 'oidc';
  ssoIssuerUrl: string;
  ssoEntityId: string;
  scimEnabled: boolean;
  enforceMfa: boolean;
  maxSessionHours: number;
  ipAllowlist: string[];
  siemWebhookUrl: string;
  retentionDays: number;
  legalHoldEnabled: boolean;
  dataRegion: string;
  slaContactEmail: string;
  brandName: string;
  brandAccentHue: number;
  recoveryPolicy: 'token-only' | 'token-and-email';
  integrations: Array<{ id: string; name: string; scope: string; status: 'ACTIVE' | 'REVOKED' }>;
}

const DEFAULT_ENTERPRISE_SETTINGS: EnterpriseSettingsState = {
  ssoProvider: 'none',
  ssoIssuerUrl: '',
  ssoEntityId: '',
  scimEnabled: false,
  enforceMfa: false,
  maxSessionHours: 168,
  ipAllowlist: [],
  siemWebhookUrl: '',
  retentionDays: 365,
  legalHoldEnabled: false,
  dataRegion: 'self-hosted',
  slaContactEmail: '',
  brandName: 'Thittam',
  brandAccentHue: 185,
  recoveryPolicy: 'token-only',
  integrations: [
    { id: 'int-smtp', name: 'SMTP Mailer', scope: 'auth:emails', status: process.env.SMTP_HOST ? 'ACTIVE' : 'REVOKED' },
    { id: 'int-s3', name: 'S3 Object Storage', scope: 'files:rw', status: process.env.S3_BUCKET ? 'ACTIVE' : 'REVOKED' },
    { id: 'int-redis', name: 'Redis Rate Limiter', scope: 'cache:rw', status: process.env.REDIS_URL ? 'ACTIVE' : 'REVOKED' },
  ],
};

async function loadLatestSettings(): Promise<EnterpriseSettingsState> {
  const row = await db.activityLog.findFirst({
    where: { entityType: 'enterprise_settings', entityId: 'default' },
    orderBy: { createdAt: 'desc' },
    select: { meta: true },
  });
  if (!row?.meta) return DEFAULT_ENTERPRISE_SETTINGS;
  const parsed = safeJsonParse<Partial<EnterpriseSettingsState>>(row.meta, {});
  return { ...DEFAULT_ENTERPRISE_SETTINGS, ...parsed };
}

export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 60, windowMs: 60 * 1000, keyPrefix: 'ent_settings_get' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const [settings, userCount, projectCount, taskCount, sessionCount] = await Promise.all([
    loadLatestSettings(),
    db.user.count(),
    db.project.count(),
    db.task.count(),
    db.session.count(),
  ]);

  return NextResponse.json(
    {
      settings,
      usage: { users: userCount, projects: projectCount, tasks: taskCount, activeSessions: sessionCount },
    },
    { headers: SECURITY_HEADERS }
  );
}

export async function PATCH(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 20, windowMs: 60 * 1000, keyPrefix: 'ent_settings_patch' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const current = await loadLatestSettings();

  if (body.brandAccentHue !== undefined) {
    const hueCheck = validateEnterpriseAccentHue(Number(body.brandAccentHue));
    if (!hueCheck.valid) {
      return NextResponse.json({ error: hueCheck.error }, { status: 400, headers: SECURITY_HEADERS });
    }
  }

  const next: EnterpriseSettingsState = {
    ssoProvider: ['none', 'saml', 'oidc'].includes(body.ssoProvider) ? body.ssoProvider : current.ssoProvider,
    ssoIssuerUrl: typeof body.ssoIssuerUrl === 'string' ? body.ssoIssuerUrl.trim().slice(0, 300) : current.ssoIssuerUrl,
    ssoEntityId: typeof body.ssoEntityId === 'string' ? body.ssoEntityId.trim().slice(0, 200) : current.ssoEntityId,
    scimEnabled: typeof body.scimEnabled === 'boolean' ? body.scimEnabled : current.scimEnabled,
    enforceMfa: typeof body.enforceMfa === 'boolean' ? body.enforceMfa : current.enforceMfa,
    maxSessionHours: Number.isFinite(Number(body.maxSessionHours)) ? Math.min(720, Math.max(1, Number(body.maxSessionHours))) : current.maxSessionHours,
    ipAllowlist: Array.isArray(body.ipAllowlist) ? body.ipAllowlist.map((x: unknown) => String(x).trim()).filter(Boolean) : current.ipAllowlist,
    siemWebhookUrl: typeof body.siemWebhookUrl === 'string' ? body.siemWebhookUrl.trim().slice(0, 300) : current.siemWebhookUrl,
    retentionDays: Number.isFinite(Number(body.retentionDays)) ? Math.min(3650, Math.max(30, Number(body.retentionDays))) : current.retentionDays,
    legalHoldEnabled: typeof body.legalHoldEnabled === 'boolean' ? body.legalHoldEnabled : current.legalHoldEnabled,
    dataRegion: typeof body.dataRegion === 'string' ? body.dataRegion.trim().slice(0, 80) : current.dataRegion,
    slaContactEmail: typeof body.slaContactEmail === 'string' ? body.slaContactEmail.trim().slice(0, 150) : current.slaContactEmail,
    brandName: typeof body.brandName === 'string' && body.brandName.trim() ? body.brandName.trim().slice(0, 40) : current.brandName,
    brandAccentHue: body.brandAccentHue !== undefined ? Number(body.brandAccentHue) : current.brandAccentHue,
    recoveryPolicy: body.recoveryPolicy === 'token-and-email' ? 'token-and-email' : body.recoveryPolicy === 'token-only' ? 'token-only' : current.recoveryPolicy,
    integrations: Array.isArray(body.integrations) ? body.integrations : current.integrations,
  };

  await db.activityLog.create({
    data: {
      entityType: 'enterprise_settings',
      entityId: 'default',
      action: 'enterprise_settings_updated',
      actorId: session.id,
      meta: JSON.stringify(next),
    },
  });

  await appendAuthAudit({
    action: 'enterprise_settings_updated',
    actorEmail: session.email,
    ipAddress: getClientIp(req),
    meta: { ssoProvider: next.ssoProvider, enforceMfa: next.enforceMfa, legalHoldEnabled: next.legalHoldEnabled },
  });

  return NextResponse.json({ success: true, settings: next }, { headers: SECURITY_HEADERS });
}
