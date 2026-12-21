/**
 * Centralized, typed environment configuration with safe dev defaults.
 */

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseList(value: string | undefined, fallback: string[]): string[] {
  if (!value || !value.trim()) return fallback;
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export const env = {
  get isProduction() {
    return process.env.NODE_ENV === 'production';
  },
  get port() {
    return parsePositiveInt(process.env.PORT, 3000);
  },
  get appVersion() {
    return process.env.APP_VERSION || '2.0.0';
  },
  get logLevel() {
    const level = (process.env.LOG_LEVEL || 'info').toLowerCase();
    return ['debug', 'info', 'warn', 'error'].includes(level) ? level : 'info';
  },
  get databaseUrl() {
    return process.env.DATABASE_URL || '';
  },
  get uploadDir() {
    return process.env.UPLOAD_DIR || './uploads';
  },
  get maxUploadBytes() {
    return parsePositiveInt(process.env.MAX_UPLOAD_BYTES, 10 * 1024 * 1024); // 10 MB
  },
  get allowedOrigins() {
    return parseList(process.env.ALLOWED_ORIGINS, ['http://localhost:3000', 'http://127.0.0.1:3000']);
  },
  get sessionInactivityMs() {
    return parsePositiveInt(process.env.SESSION_INACTIVITY_MS, 30 * 60 * 1000); // 30 minutes
  },
  get sessionExpiryMs() {
    return parsePositiveInt(process.env.SESSION_EXPIRY_MS, 7 * 24 * 60 * 60 * 1000); // 7 days
  },
  get forceHsts() {
    return process.env.FORCE_HSTS === 'true';
  },
  get redisUrl() {
    return process.env.REDIS_URL?.trim() || null;
  },
  get s3() {
    const bucket = process.env.S3_BUCKET?.trim() || '';
    const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim() || '';
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || '';
    const endpoint = process.env.S3_ENDPOINT?.trim() || '';
    const region = process.env.S3_REGION?.trim() || 'us-east-1';
    const configured = Boolean(bucket && accessKeyId && secretAccessKey);
    return { configured, bucket, accessKeyId, secretAccessKey, endpoint, region };
  },
  get activityLogRetentionDays() {
    return parsePositiveInt(process.env.ACTIVITY_LOG_RETENTION_DAYS, 365);
  },
  get sessionRetentionDays() {
    return parsePositiveInt(process.env.SESSION_RETENTION_DAYS, 30);
  },
  get defaultLocale() {
    return process.env.DEFAULT_LOCALE?.trim() || 'en';
  },
  get enableTrialMode() {
    return process.env.ENABLE_TRIAL_MODE === 'true';
  },
};

export function validateEnvironment(): { valid: boolean; warnings: string[] } {
  const warnings: string[] = [];
  if (!env.databaseUrl) {
    warnings.push('DATABASE_URL is not set');
  }
  if (env.isProduction && env.databaseUrl.startsWith('file:')) {
    warnings.push('SQLite DATABASE_URL detected in production; PostgreSQL is recommended for scale');
  }
  if (env.isProduction && env.allowedOrigins.every((o) => o.includes('localhost'))) {
    warnings.push('ALLOWED_ORIGINS only contains localhost origins in production');
  }
  return { valid: env.databaseUrl.length > 0, warnings };
}
