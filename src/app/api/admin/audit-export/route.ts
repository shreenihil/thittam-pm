import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { applyRateLimit } from '@/lib/rateLimit';
import { SECURITY_HEADERS, sanitizeCsvCell } from '@/lib/security';

export async function GET(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 15, windowMs: 60 * 1000, keyPrefix: 'audit_export' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const { searchParams } = new URL(req.url);
  const format = searchParams.get('format') === 'csv' ? 'csv' : 'json';

  const [authLogs, activityLogs] = await Promise.all([
    db.authAuditLog.findMany({ orderBy: { seq: 'desc' }, take: 500 }),
    db.activityLog.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }),
  ]);

  if (format === 'csv') {
    const header = ['stream', 'timestamp', 'action', 'actor', 'target', 'hash'].join(',');
    const rows = [
      ...authLogs.map((l) => [
        'auth',
        l.createdAt.toISOString(),
        sanitizeCsvCell(l.action),
        sanitizeCsvCell(l.actorEmail),
        sanitizeCsvCell(l.targetEmail || ''),
        l.hash,
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')),
      ...activityLogs.map((l) => [
        'activity',
        l.createdAt.toISOString(),
        sanitizeCsvCell(l.action),
        sanitizeCsvCell(l.actorId),
        sanitizeCsvCell(`${l.entityType}:${l.entityId}`),
        '',
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')),
    ];
    return new NextResponse([header, ...rows].join('\n'), {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="thittam-audit-export.csv"',
      },
    });
  }

  return new NextResponse(
    JSON.stringify({ exportedAt: new Date().toISOString(), authLogs, activityLogs }, null, 2),
    {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/json',
        'Content-Disposition': 'attachment; filename="thittam-audit-export.json"',
      },
    }
  );
}
