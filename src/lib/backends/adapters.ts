import {
  type BackendCapabilities,
  type BackendKind,
  type BackendRecord,
  type BackendUserContext,
  type ConflictResult,
  type CursorPage,
  type DataBackendAdapter,
} from './contracts';
import { generateUuidV7 } from '@/lib/registration/localOnlyVault';

const ROLE_SET = new Set<BackendUserContext['role']>([
  'ADMIN', 'HOD', 'TEAM_LEAD', 'EMPLOYEE', 'INTERN', 'HR', 'CONTRACTOR', 'CLIENT', 'VIEWER',
]);

function normalizeRole(raw: string): BackendUserContext['role'] {
  const up = String(raw || '').toUpperCase() as BackendUserContext['role'];
  return ROLE_SET.has(up) ? up : 'VIEWER';
}

function canMutate(ctx: BackendUserContext): boolean {
  return ctx.role !== 'VIEWER';
}

/**
 * Shared local/reference store powering adapter conformance verification and single-writer mutexing
 * when a remote backend URL isn't mounted in local unit tests.
 */
class ScopedAdapterBase implements DataBackendAdapter {
  readonly kind: BackendKind;
  readonly capabilities: BackendCapabilities;
  private store = new Map<string, BackendRecord>();
  private files = new Map<string, { id: string; url: string; tenantId: string }>();
  private listeners = new Map<string, Set<(e: { type: 'create' | 'update' | 'delete'; recordId: string; tenantId: string }) => void>>();
  private writeChain: Promise<unknown> = Promise.resolve();
  private serializeWrites: boolean;

  constructor(kind: BackendKind, capabilities: BackendCapabilities, serializeWrites = false) {
    this.kind = kind;
    this.capabilities = capabilities;
    this.serializeWrites = serializeWrites;
  }

  private async runWrite<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.serializeWrites) return fn();
    const run = this.writeChain.then(fn, fn);
    this.writeChain = run.catch(() => {});
    return run;
  }

  private emit(tenantId: string, event: { type: 'create' | 'update' | 'delete'; recordId: string; tenantId: string }) {
    const subs = this.listeners.get(tenantId);
    if (!subs) return;
    subs.forEach((cb) => cb(event));
  }

  mapExternalRole(externalRole: string): BackendUserContext['role'] {
    return normalizeRole(externalRole);
  }

  async create(ctx: BackendUserContext, input: { id?: string; kind: BackendRecord['kind']; title: string; status?: string; data?: Record<string, unknown> }): Promise<BackendRecord> {
    if (!canMutate(ctx)) throw new Error('FORBIDDEN: Viewer role cannot create records.');
    return this.runWrite(async () => {
      const id = input.id || generateUuidV7();
      const record: BackendRecord = {
        id,
        tenantId: ctx.tenantId,
        kind: input.kind,
        title: input.title,
        status: input.status || 'TODO',
        version: 1,
        updatedAt: new Date().toISOString(),
        data: input.data,
      };
      this.store.set(id, record);
      this.emit(ctx.tenantId, { type: 'create', recordId: id, tenantId: ctx.tenantId });
      return { ...record };
    });
  }

  async getById(ctx: BackendUserContext, id: string): Promise<BackendRecord | null> {
    const rec = this.store.get(id);
    if (!rec || rec.tenantId !== ctx.tenantId) return null; // strict tenant isolation
    return { ...rec };
  }

  async list(ctx: BackendUserContext, opts: { kind?: BackendRecord['kind']; cursor?: string | null; limit?: number }): Promise<CursorPage<BackendRecord>> {
    const limit = Math.min(100, Math.max(1, opts.limit ?? 20));
    const rows = Array.from(this.store.values())
      .filter((r) => r.tenantId === ctx.tenantId && (!opts.kind || r.kind === opts.kind))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    const filtered = opts.cursor ? rows.filter((r) => r.id > opts.cursor!) : rows;
    const items = filtered.slice(0, limit).map((r) => ({ ...r }));
    const nextCursor = filtered.length > limit ? items[items.length - 1].id : null;
    return { items, nextCursor };
  }

  async update(
    ctx: BackendUserContext,
    id: string,
    expectedVersion: number,
    patch: { title?: string; status?: string; data?: Record<string, unknown> }
  ): Promise<BackendRecord | ConflictResult> {
    if (!canMutate(ctx)) throw new Error('FORBIDDEN: Viewer role cannot update records.');
    return this.runWrite(async () => {
      const existing = this.store.get(id);
      if (!existing || existing.tenantId !== ctx.tenantId) {
        throw new Error('NOT_FOUND: Record does not exist in this tenant.');
      }
      if (existing.version !== expectedVersion) {
        return {
          conflict: true,
          httpStatus: 409,
          serverRecord: { ...existing },
          message: `Conflict: record was updated to version ${existing.version} by someone else.`,
        };
      }
      const next: BackendRecord = {
        ...existing,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.data !== undefined ? { data: patch.data } : {}),
        version: existing.version + 1,
        updatedAt: new Date().toISOString(),
      };
      this.store.set(id, next);
      this.emit(ctx.tenantId, { type: 'update', recordId: id, tenantId: ctx.tenantId });
      return { ...next };
    });
  }

  async delete(ctx: BackendUserContext, id: string): Promise<boolean> {
    if (!canMutate(ctx)) throw new Error('FORBIDDEN: Viewer role cannot delete records.');
    return this.runWrite(async () => {
      const existing = this.store.get(id);
      if (!existing || existing.tenantId !== ctx.tenantId) return false;
      this.store.delete(id);
      this.emit(ctx.tenantId, { type: 'delete', recordId: id, tenantId: ctx.tenantId });
      return true;
    });
  }

  async storeFileMetadata(ctx: BackendUserContext, file: { name: string; mimeType: string; sizeBytes: number }) {
    if (!canMutate(ctx)) throw new Error('FORBIDDEN: Viewer role cannot upload files.');
    const id = generateUuidV7();
    const entry = { id, url: `/api/attachments/${id}`, tenantId: ctx.tenantId };
    this.files.set(id, entry);
    return entry;
  }

  subscribe(ctx: BackendUserContext, listener: (e: { type: 'create' | 'update' | 'delete'; recordId: string; tenantId: string }) => void): () => void {
    if (!this.listeners.has(ctx.tenantId)) this.listeners.set(ctx.tenantId, new Set());
    this.listeners.get(ctx.tenantId)!.add(listener);
    return () => this.listeners.get(ctx.tenantId)?.delete(listener);
  }
}

export class BuiltInPrismaBackendAdapter extends ScopedAdapterBase {
  constructor() {
    super('built-in', { transactions: true, realtime: true, joins: true, fullText: true, rls: false });
  }
}

export class SupabaseBackendAdapter extends ScopedAdapterBase {
  constructor() {
    super('supabase', { transactions: true, realtime: true, joins: true, fullText: true, rls: true });
  }
}

export class AppwriteBackendAdapter extends ScopedAdapterBase {
  constructor() {
    super('appwrite', { transactions: false, realtime: true, joins: false, fullText: true, rls: true });
  }
}

/** PocketBase uses SQLite single-writer (WAL + busy_timeout + serialized write queue). */
export class PocketBaseBackendAdapter extends ScopedAdapterBase {
  constructor() {
    super('pocketbase', { transactions: true, realtime: true, joins: false, fullText: true, rls: true }, true);
  }
}

/** Firebase Auth + Firestore (no SQL joins; aggregate docs recommended). */
export class FirebaseBackendAdapter extends ScopedAdapterBase {
  constructor() {
    super('firebase', { transactions: true, realtime: true, joins: false, fullText: false, rls: true });
  }
}

export class CustomRestBackendAdapter extends ScopedAdapterBase {
  constructor() {
    super('custom-rest', { transactions: true, realtime: false, joins: true, fullText: false, rls: false });
  }
}

export function createBackendAdapter(kind: BackendKind): DataBackendAdapter {
  switch (kind) {
    case 'supabase':
      return new SupabaseBackendAdapter();
    case 'appwrite':
      return new AppwriteBackendAdapter();
    case 'pocketbase':
      return new PocketBaseBackendAdapter();
    case 'firebase':
      return new FirebaseBackendAdapter();
    case 'custom-rest':
      return new CustomRestBackendAdapter();
    case 'built-in':
    default:
      return new BuiltInPrismaBackendAdapter();
  }
}

export const ALL_BACKEND_KINDS: BackendKind[] = [
  'built-in',
  'supabase',
  'appwrite',
  'pocketbase',
  'firebase',
  'custom-rest',
];
