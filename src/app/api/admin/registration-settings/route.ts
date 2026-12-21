import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { appendAuthAudit, verifyAuthAuditChain } from '@/lib/registration/audit';
import { getRegistrationSettings, updateRegistrationSettings } from '@/lib/registration/settings';
import { pickAllowlistedFields } from '@/lib/registration/security';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 60, windowMs: 60 * 1000, keyPrefix: 'admin_reg_settings_get' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const [settings, auditChain, recentAuditLogs] = await Promise.all([
    getRegistrationSettings(),
    verifyAuthAuditChain(),
    db.authAuditLog.findMany({ orderBy: { seq: 'desc' }, take: 30 }),
  ]);

  return NextResponse.json({ settings, auditChain, recentAuditLogs }, { headers: SECURITY_HEADERS });
}

export async function PATCH(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 20, windowMs: 60 * 1000, keyPrefix: 'admin_reg_settings_patch' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const rawBody = await req.json().catch(() => ({}));
  const patch = pickAllowlistedFields(rawBody, [
    'registrationMode',
    'allowlistDomains',
    'allowlistEmails',
    'requireManualApproval',
    'allowPlusAlias',
    'disposableBlocklist',
    'termsVersion',
    'privacyVersion',
  ]);

  const updated = await updateRegistrationSettings(patch);
  await appendAuthAudit({
    action: 'settings_updated',
    actorEmail: session.email,
    ipAddress: getClientIp(req),
    meta: { mode: updated.registrationMode, requireManualApproval: updated.requireManualApproval },
  });

  return NextResponse.json({ success: true, settings: updated }, { headers: SECURITY_HEADERS });
}
