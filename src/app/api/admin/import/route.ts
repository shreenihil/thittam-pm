import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS } from '@/lib/security';

const ALLOWED_SOURCES = new Set(['csv', 'jira', 'asana', 'trello']);
const ALLOWED_PRIORITIES = new Set(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
const MAX_IMPORT_ROWS = 200;

interface ImportRow {
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
}

function parseSimpleCsv(csvText: string): ImportRow[] {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  return lines.slice(1, MAX_IMPORT_ROWS + 1).map((line) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { row[h] = cols[i] || ''; });
    return {
      title: row.title || row.summary || row.name || '',
      description: row.description || row.notes || '',
      status: row.status || 'TODO',
      priority: row.priority || 'MEDIUM',
    };
  });
}

export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 15, windowMs: 60 * 1000, keyPrefix: 'admin_import' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const source = ALLOWED_SOURCES.has(body?.source) ? body.source : 'csv';
  const dryRun = body?.dryRun !== false;
  const projectId = typeof body?.projectId === 'string' ? body.projectId.trim() : '';

  const rows: ImportRow[] = Array.isArray(body?.rows)
    ? body.rows.slice(0, MAX_IMPORT_ROWS)
    : typeof body?.csvText === 'string'
      ? parseSimpleCsv(body.csvText)
      : [];

  const validRows = rows
    .map((r, idx) => ({
      index: idx + 1,
      title: String(r.title || '').trim().slice(0, 160),
      description: String(r.description || '').trim().slice(0, 1000) || null,
      status: ['TODO', 'IN_PROGRESS', 'ON_HOLD', 'DONE'].includes(String(r.status || '').toUpperCase())
        ? String(r.status).toUpperCase()
        : 'TODO',
      priority: ALLOWED_PRIORITIES.has(String(r.priority || '').toUpperCase())
        ? String(r.priority).toUpperCase()
        : 'MEDIUM',
    }))
    .filter((r) => r.title.length >= 2);

  if (dryRun) {
    return NextResponse.json(
      {
        dryRun: true,
        source,
        totalRowsReceived: rows.length,
        validCount: validRows.length,
        skippedCount: rows.length - validRows.length,
        preview: validRows.slice(0, 10),
      },
      { headers: SECURITY_HEADERS }
    );
  }

  if (!projectId) {
    return NextResponse.json({ error: 'Select a target projectId before committing import.' }, { status: 400, headers: SECURITY_HEADERS });
  }
  const project = await db.project.findUnique({ where: { id: projectId }, select: { id: true, projectNumber: true } });
  if (!project) {
    return NextResponse.json({ error: 'Target project not found.' }, { status: 404, headers: SECURITY_HEADERS });
  }

  let createdCount = 0;
  for (let i = 0; i < validRows.length; i++) {
    const r = validRows[i];
    const taskNumber = `IMP-${project.projectNumber.slice(0, 4)}-${Date.now().toString().slice(-5)}-${i + 1}`;
    await db.task.create({
      data: {
        taskNumber,
        projectId: project.id,
        title: r.title,
        description: r.description,
        status: r.status,
        priority: r.priority,
        version: 1,
      },
    });
    createdCount++;
  }

  await db.activityLog.create({
    data: {
      entityType: 'import',
      entityId: project.id,
      action: `imported_${source}`,
      actorId: session.id,
      meta: JSON.stringify({ createdCount, source }),
    },
  });

  return NextResponse.json({ dryRun: false, source, createdCount }, { status: 201, headers: SECURITY_HEADERS });
}
