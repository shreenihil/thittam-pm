/**
 * Unified Pluggable Backend Contract (Part B).
 * Every backend declares capability flags and passes the shared conformance suite.
 */

export type BackendKind = 'built-in' | 'supabase' | 'appwrite' | 'pocketbase' | 'firebase' | 'custom-rest';

export interface BackendCapabilities {
  transactions: boolean;
  realtime: boolean;
  joins: boolean;
  fullText: boolean;
  rls: boolean;
}

export interface BackendUserContext {
  userId: string;
  tenantId: string;
  role: 'ADMIN' | 'HOD' | 'TEAM_LEAD' | 'EMPLOYEE' | 'INTERN' | 'HR' | 'CONTRACTOR' | 'CLIENT' | 'VIEWER';
}

export interface BackendRecord {
  id: string;
  tenantId: string;
  kind: 'project' | 'task';
  title: string;
  status: string;
  version: number;
  updatedAt: string;
  data?: Record<string, unknown>;
}

export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ConflictResult {
  conflict: true;
  httpStatus: 409;
  serverRecord: BackendRecord;
  message: string;
}

export interface DataBackendAdapter {
  readonly kind: BackendKind;
  readonly capabilities: BackendCapabilities;

  create(ctx: BackendUserContext, input: { id?: string; kind: BackendRecord['kind']; title: string; status?: string; data?: Record<string, unknown> }): Promise<BackendRecord>;
  getById(ctx: BackendUserContext, id: string): Promise<BackendRecord | null>;
  list(ctx: BackendUserContext, opts: { kind?: BackendRecord['kind']; cursor?: string | null; limit?: number }): Promise<CursorPage<BackendRecord>>;
  update(ctx: BackendUserContext, id: string, expectedVersion: number, patch: { title?: string; status?: string; data?: Record<string, unknown> }): Promise<BackendRecord | ConflictResult>;
  delete(ctx: BackendUserContext, id: string): Promise<boolean>;
  storeFileMetadata(ctx: BackendUserContext, file: { name: string; mimeType: string; sizeBytes: number }): Promise<{ id: string; url: string; tenantId: string }>;
  subscribe(ctx: BackendUserContext, listener: (event: { type: 'create' | 'update' | 'delete'; recordId: string; tenantId: string }) => void): () => void;
  mapExternalRole(externalRole: string): BackendUserContext['role'];
}

/**
 * Firebase Firestore per-operation cost estimator (based on standard Blaze list pricing assumptions;
 * actual pricing varies by region — always confirm on Firebase pricing docs).
 */
export function estimateFirestoreMonthlyCost(params: {
  activeUsers: number;
  readsPerUserPerDay: number;
  writesPerUserPerDay: number;
  deletesPerUserPerDay?: number;
}) {
  const days = 30;
  const totalReads = Math.max(0, params.activeUsers * params.readsPerUserPerDay * days);
  const totalWrites = Math.max(0, params.activeUsers * params.writesPerUserPerDay * days);
  const totalDeletes = Math.max(0, params.activeUsers * (params.deletesPerUserPerDay || 2) * days);
  // Spark free allowance approximation: 50k reads/day, 20k writes/day, 20k deletes/day
  const billableReads = Math.max(0, totalReads - 1_500_000);
  const billableWrites = Math.max(0, totalWrites - 600_000);
  const billableDeletes = Math.max(0, totalDeletes - 600_000);
  // Approximate Blaze US rates per 100k ops: $0.06 read, $0.18 write, $0.02 delete
  const estimatedUsd =
    (billableReads / 100_000) * 0.06 +
    (billableWrites / 100_000) * 0.18 +
    (billableDeletes / 100_000) * 0.02;
  return {
    totalReads,
    totalWrites,
    totalDeletes,
    estimatedUsd: Number(estimatedUsd.toFixed(2)),
    warning:
      estimatedUsd > 20
        ? 'High Firestore operation estimate! Prefer aggregate summary docs and longer polling intervals, or use PostgreSQL.'
        : 'Estimate is within low-cost tier. Use aggregate docs for dashboards to avoid read amplification.',
  };
}
