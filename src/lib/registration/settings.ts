import { db } from '@/lib/db';
import { safeJsonParse } from '@/lib/security';

export type RegistrationMode = 'invite-only' | 'allowlist' | 'open';

export interface EffectiveRegistrationSettings {
  registrationMode: RegistrationMode;
  allowlistDomains: string[];
  allowlistEmails: string[];
  requireManualApproval: boolean;
  allowPlusAlias: boolean;
  disposableBlocklist: string[];
  termsVersion: string;
  privacyVersion: string;
}

const VALID_MODES = new Set<RegistrationMode>(['invite-only', 'allowlist', 'open']);

function parseCsvEnv(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function getEnvDefaultRegistrationSettings(): EffectiveRegistrationSettings {
  const rawMode = (process.env.REGISTRATION_MODE || 'invite-only').trim().toLowerCase() as RegistrationMode;
  return {
    registrationMode: VALID_MODES.has(rawMode) ? rawMode : 'invite-only',
    allowlistDomains: parseCsvEnv(process.env.ALLOWED_EMAIL_DOMAINS),
    allowlistEmails: parseCsvEnv(process.env.ALLOWED_EMAIL_ADDRESSES),
    requireManualApproval: process.env.REGISTRATION_REQUIRE_APPROVAL === 'true',
    allowPlusAlias: process.env.ALLOW_PLUS_ALIAS !== 'false',
    disposableBlocklist: parseCsvEnv(process.env.DISPOSABLE_EMAIL_DOMAINS),
    termsVersion: '2026-01',
    privacyVersion: '2026-01',
  };
}

export async function getRegistrationSettings(): Promise<EffectiveRegistrationSettings> {
  const defaults = getEnvDefaultRegistrationSettings();
  const row = await db.workspaceSetting.findUnique({ where: { id: 'default' } }).catch(() => null);
  if (!row) return defaults;

  const mode = VALID_MODES.has(row.registrationMode as RegistrationMode)
    ? (row.registrationMode as RegistrationMode)
    : defaults.registrationMode;

  return {
    registrationMode: mode,
    allowlistDomains: safeJsonParse<string[]>(row.allowlistDomains, defaults.allowlistDomains),
    allowlistEmails: safeJsonParse<string[]>(row.allowlistEmails, defaults.allowlistEmails),
    requireManualApproval: row.requireManualApproval,
    allowPlusAlias: row.allowPlusAlias,
    disposableBlocklist: safeJsonParse<string[]>(row.disposableBlocklist, defaults.disposableBlocklist),
    termsVersion: row.termsVersion,
    privacyVersion: row.privacyVersion,
  };
}

export async function updateRegistrationSettings(
  patch: Partial<EffectiveRegistrationSettings>
): Promise<EffectiveRegistrationSettings> {
  const current = await getRegistrationSettings();
  const next: EffectiveRegistrationSettings = {
    registrationMode: patch.registrationMode && VALID_MODES.has(patch.registrationMode)
      ? patch.registrationMode
      : current.registrationMode,
    allowlistDomains: Array.isArray(patch.allowlistDomains)
      ? [...new Set(patch.allowlistDomains.map((d) => String(d).trim().toLowerCase().replace(/^@/, '')).filter(Boolean))]
      : current.allowlistDomains,
    allowlistEmails: Array.isArray(patch.allowlistEmails)
      ? [...new Set(patch.allowlistEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))]
      : current.allowlistEmails,
    requireManualApproval: typeof patch.requireManualApproval === 'boolean'
      ? patch.requireManualApproval
      : current.requireManualApproval,
    allowPlusAlias: typeof patch.allowPlusAlias === 'boolean'
      ? patch.allowPlusAlias
      : current.allowPlusAlias,
    disposableBlocklist: Array.isArray(patch.disposableBlocklist)
      ? [...new Set(patch.disposableBlocklist.map((d) => String(d).trim().toLowerCase()).filter(Boolean))]
      : current.disposableBlocklist,
    termsVersion: typeof patch.termsVersion === 'string' && patch.termsVersion.trim()
      ? patch.termsVersion.trim()
      : current.termsVersion,
    privacyVersion: typeof patch.privacyVersion === 'string' && patch.privacyVersion.trim()
      ? patch.privacyVersion.trim()
      : current.privacyVersion,
  };

  await db.workspaceSetting.upsert({
    where: { id: 'default' },
    update: {
      registrationMode: next.registrationMode,
      allowlistDomains: JSON.stringify(next.allowlistDomains),
      allowlistEmails: JSON.stringify(next.allowlistEmails),
      requireManualApproval: next.requireManualApproval,
      allowPlusAlias: next.allowPlusAlias,
      disposableBlocklist: JSON.stringify(next.disposableBlocklist),
      termsVersion: next.termsVersion,
      privacyVersion: next.privacyVersion,
    },
    create: {
      id: 'default',
      registrationMode: next.registrationMode,
      allowlistDomains: JSON.stringify(next.allowlistDomains),
      allowlistEmails: JSON.stringify(next.allowlistEmails),
      requireManualApproval: next.requireManualApproval,
      allowPlusAlias: next.allowPlusAlias,
      disposableBlocklist: JSON.stringify(next.disposableBlocklist),
      termsVersion: next.termsVersion,
      privacyVersion: next.privacyVersion,
    },
  });

  return next;
}
