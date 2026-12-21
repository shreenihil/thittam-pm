/**
 * Environment-driven feature flag registry with safe enterprise defaults.
 * Override via FEATURE_FLAGS env var, e.g. "impersonation:false,gdpr_tools:true"
 */

export type FeatureFlagName =
  | 'gdpr_tools'
  | 'impersonation'
  | 's3_uploads'
  | 'redis_rate_limiting'
  | 'pwa_enabled'
  | 'i18n_beta'
  | 'strict_csrf';

const DEFAULT_FLAGS: Record<FeatureFlagName, boolean> = {
  gdpr_tools: true,
  impersonation: true,
  s3_uploads: true,
  redis_rate_limiting: true,
  pwa_enabled: true,
  i18n_beta: false,
  strict_csrf: false,
};

function parseOverrides(raw: string | undefined): Partial<Record<FeatureFlagName, boolean>> {
  if (!raw || !raw.trim()) return {};
  const result: Partial<Record<FeatureFlagName, boolean>> = {};
  for (const pair of raw.split(',')) {
    const [rawKey, rawVal] = pair.split(':').map((s) => s?.trim());
    if (!rawKey || !rawVal) continue;
    if (rawKey in DEFAULT_FLAGS) {
      result[rawKey as FeatureFlagName] = rawVal === 'true' || rawVal === '1';
    }
  }
  return result;
}

export function getAllFeatureFlags(): Record<FeatureFlagName, boolean> {
  return {
    ...DEFAULT_FLAGS,
    ...parseOverrides(process.env.FEATURE_FLAGS),
  };
}

export function isFeatureEnabled(flag: FeatureFlagName): boolean {
  const flags = getAllFeatureFlags();
  return Boolean(flags[flag]);
}
