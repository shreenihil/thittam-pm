import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { createFeedSecretToken } from '@/lib/calendar/ics';
import { SECURITY_HEADERS } from '@/lib/security';

export async function GET() {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const feeds = await db.calendarFeedToken.findMany({
    where: { userId: session.id, revokedAt: null },
    select: { id: true, scope: true, scopeId: true, label: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  const integrations = {
    googleOAuthConfigured: Boolean(process.env.GOOGLE_CALENDAR_CLIENT_ID && process.env.GOOGLE_CALENDAR_CLIENT_SECRET),
    outlookOAuthConfigured: Boolean(process.env.OUTLOOK_CALENDAR_CLIENT_ID && process.env.OUTLOOK_CALENDAR_CLIENT_SECRET),
    caldavConfigured: Boolean(process.env.CALDAV_BASE_URL),
  };
  return NextResponse.json({ feeds, integrations }, { headers: SECURITY_HEADERS });
}

export async function POST(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const scope = body.scope === 'ORG' || body.scope === 'PROJECT' ? body.scope : 'USER';
  const { rawToken, tokenHash } = createFeedSecretToken();

  const row = await db.calendarFeedToken.create({
    data: {
      userId: session.id,
      scope,
      scopeId: typeof body.scopeId === 'string' ? body.scopeId : null,
      tokenHash,
      label: typeof body.label === 'string' && body.label.trim() ? body.label.trim().slice(0, 80) : `${scope} Calendar Feed`,
    },
    select: { id: true, label: true, scope: true, createdAt: true },
  });

  return NextResponse.json({ feed: row, feedUrl: `/api/calendar/ics/${rawToken}` }, { status: 201, headers: SECURITY_HEADERS });
}

export async function DELETE(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });

  const id = new URL(req.url).searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'Feed id required' }, { status: 400, headers: SECURITY_HEADERS });
  await db.calendarFeedToken.updateMany({
    where: { id, userId: session.id },
    data: { revokedAt: new Date() },
  });
  return NextResponse.json({ ok: true }, { headers: SECURITY_HEADERS });
}
