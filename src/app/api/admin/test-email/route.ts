import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { sendAuthEmail } from '@/lib/registration/mailer';
import { appendAuthAudit } from '@/lib/registration/audit';
import { applyRateLimit, getClientIp } from '@/lib/rateLimit';
import { isValidEmail, SECURITY_HEADERS } from '@/lib/security';

export async function POST(req: Request) {
  const rl = applyRateLimit(req, { maxHits: 5, windowMs: 60 * 1000, keyPrefix: 'admin_test_email' });
  if (!rl.isAllowed) return rl.response!;

  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: SECURITY_HEADERS });
  if (session.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers: SECURITY_HEADERS });

  const body = await req.json().catch(() => ({}));
  const targetEmail = typeof body.to === 'string' && isValidEmail(body.to) ? body.to.trim() : session.email;
  const smtpConfigured = Boolean(process.env.SMTP_HOST?.trim());

  const result = await sendAuthEmail({
    to: targetEmail,
    subject: 'Thittam PM — Test Email',
    text: 'Success! Your Thittam PM email settings are working and can send verification, invite, and security alert emails.',
  });

  await appendAuthAudit({
    action: 'smtp_test_email',
    actorEmail: session.email,
    targetEmail,
    ipAddress: getClientIp(req),
    meta: { delivered: result.delivered, mode: result.mode },
  }).catch(() => {});

  return NextResponse.json(
    {
      ok: result.delivered,
      delivered: result.delivered,
      mode: result.mode,
      smtpConfigured,
      message:
        result.mode === 'smtp'
          ? `Test email sent to ${targetEmail} via SMTP.`
          : result.mode === 'dev-console'
            ? 'SMTP is not set up yet, so the test email was printed to your server console (dev mode).'
            : 'SMTP is not configured or delivery failed. Set SMTP_HOST, SMTP_USER, and SMTP_PASS in your .env file.',
    },
    { status: result.delivered ? 200 : 502, headers: SECURITY_HEADERS }
  );
}
