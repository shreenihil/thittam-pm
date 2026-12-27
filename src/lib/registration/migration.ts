import type { LocalRecord } from './localOnlyVault';

export interface MigrationDryRunSummary {
  total: number;
  byKind: Record<string, number>;
  idPreview: Array<{ localId: string; kind: string; title: string }>;
}

export interface MigrationConflict {
  localId: string;
  serverId: string;
  reason: 'identity_server_wins' | 'content_newer_on_server' | 'content_newer_on_local';
  winner: 'server' | 'local';
}

export function buildDryRunSummary(records: LocalRecord[]): MigrationDryRunSummary {
  const byKind: Record<string, number> = { project: 0, task: 0, note: 0 };
  for (const r of records) {
    byKind[r.kind] = (byKind[r.kind] || 0) + 1;
  }
  return {
    total: records.length,
    byKind,
    idPreview: records.slice(0, 10).map((r) => ({ localId: r.id, kind: r.kind, title: r.title })),
  };
}

export function chunkRecords<T>(items: T[], chunkSize = 25): T[][] {
  const size = Math.max(1, Math.min(100, chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function resolveContentConflict(localUpdatedAt: string, serverUpdatedAt: string): 'local' | 'server' {
  const lt = Date.parse(localUpdatedAt) || 0;
  const st = Date.parse(serverUpdatedAt) || 0;
  return lt > st ? 'local' : 'server';
}

/**
 * Deterministic SHA-256 checksum across sorted records (works in browser WebCrypto & Node 20+).
 */
export async function computeRecordsChecksum(records: Array<{ id: string; kind: string; title: string; updatedAt: string }>): Promise<string> {
  const canonical = records
    .map((r) => `${r.id}|${r.kind}|${r.title}|${r.updatedAt}`)
    .sort()
    .join('\n');
  const encoded = new TextEncoder().encode(canonical);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
