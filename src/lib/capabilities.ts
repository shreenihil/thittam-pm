/**
 * Runtime host capability detection driven by HOST_PROFILE env var.
 * Profiles: managed | vps | static | local
 * Every feature degrades gracefully using these flags — never hard-fail on missing infra.
 */

export type HostProfile = 'managed' | 'vps' | 'static' | 'local';
export type RealtimeTransport = 'websocket' | 'sse' | 'long-poll';
export type DbEngine = 'postgresql' | 'mysql' | 'sqlite' | 'external';

export interface HostCapabilities {
  hostProfile: HostProfile;
  websocket: boolean;
  sse: boolean;
  redis: boolean;
  backgroundWorkers: boolean;
  cronOnly: boolean;
  maxRequestSeconds: number;
  db: DbEngine;
  lowMemory: boolean;
  recommendedTransport: RealtimeTransport;
  limitedProfileNotice: string | null;
}

export function detectDbEngine(dbUrl = process.env.DATABASE_URL || ''): DbEngine {
  const lower = dbUrl.toLowerCase();
  if (lower.startsWith('postgres://') || lower.startsWith('postgresql://')) return 'postgresql';
  if (lower.startsWith('mysql://') || lower.startsWith('mariadb://')) return 'mysql';
  if (lower.startsWith('file:') || lower.includes('sqlite')) return 'sqlite';
  if (!dbUrl && process.env.HOST_PROFILE === 'static') return 'external';
  return 'sqlite';
}

export function resolveHostProfile(): HostProfile {
  const raw = (process.env.HOST_PROFILE || '').trim().toLowerCase();
  if (raw === 'managed' || raw === 'vps' || raw === 'static' || raw === 'local') return raw;
  // Auto-detect safe defaults when HOST_PROFILE is unset
  if (process.env.NODE_ENV === 'production') {
    const db = detectDbEngine();
    if (db === 'mysql' || (!process.env.REDIS_URL && process.env.CPANEL_HOST === 'true')) {
      return 'managed';
    }
    if (db === 'postgresql') return 'vps';
  }
  return 'local';
}

export function getHostCapabilities(): HostCapabilities {
  const hostProfile = resolveHostProfile();
  const db = detectDbEngine();
  const hasRedis = Boolean(process.env.REDIS_URL?.trim());
  const lowMemory = process.env.LOW_MEMORY === 'true' || hostProfile === 'managed';

  switch (hostProfile) {
    case 'managed':
      return {
        hostProfile,
        websocket: false,
        sse: false,
        redis: false,
        backgroundWorkers: false,
        cronOnly: true,
        maxRequestSeconds: 120,
        db,
        lowMemory: true,
        recommendedTransport: 'long-poll',
        limitedProfileNotice: 'Live updates refresh every few seconds on this host type (managed Node.js without WebSockets).',
      };
    case 'static':
      return {
        hostProfile,
        websocket: false,
        sse: false,
        redis: false,
        backgroundWorkers: false,
        cronOnly: true,
        maxRequestSeconds: 30,
        db: 'external',
        lowMemory: true,
        recommendedTransport: 'long-poll',
        limitedProfileNotice: 'Static frontend mode — all data and background jobs run on your external backend.',
      };
    case 'vps':
      return {
        hostProfile,
        websocket: process.env.DISABLE_WEBSOCKET !== 'true',
        sse: true,
        redis: hasRedis,
        backgroundWorkers: true,
        cronOnly: false,
        maxRequestSeconds: 300,
        db,
        lowMemory: process.env.LOW_MEMORY === 'true',
        recommendedTransport: process.env.DISABLE_WEBSOCKET === 'true' ? 'sse' : 'websocket',
        limitedProfileNotice: null,
      };
    case 'local':
    default:
      return {
        hostProfile: 'local',
        websocket: process.env.DISABLE_WEBSOCKET !== 'true',
        sse: true,
        redis: hasRedis,
        backgroundWorkers: true,
        cronOnly: false,
        maxRequestSeconds: 300,
        db,
        lowMemory: false,
        recommendedTransport: 'websocket',
        limitedProfileNotice: null,
      };
  }
}

/**
 * Computes recommended Prisma/DB pool size safely below host/DB max_connections.
 */
export function getRecommendedPoolSize(caps = getHostCapabilities()): number {
  const override = Number.parseInt(process.env.DB_POOL_SIZE || '', 10);
  if (Number.isFinite(override) && override > 0) return override;
  if (caps.db === 'sqlite') return 1;
  if (caps.hostProfile === 'managed') return 5;
  if (caps.hostProfile === 'vps') return 20;
  return 10;
}
