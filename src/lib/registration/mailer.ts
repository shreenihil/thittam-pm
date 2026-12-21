import net from 'net';
import tls from 'tls';
import { logger } from '@/lib/logger';

/**
 * Lightweight SMTP mailer with zero extra dependencies.
 * When SMTP_HOST is not configured:
 *  - In dev/test: prints the action link to server console (never logs passwords/secrets).
 *  - In prod: emits a structured warning without printing token URLs.
 */

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  actionUrl?: string;
}

function sendRawSmtp(msg: MailMessage): Promise<boolean> {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return Promise.resolve(false);

  const port = Number.parseInt(process.env.SMTP_PORT || '587', 10);
  const useTls = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || '';
  const from = process.env.SMTP_FROM || 'Thittam PM <no-reply@example.com>';
  const fromAddr = from.match(/<([^>]+)>/)?.[1] || from;

  return new Promise((resolve) => {
    const socket = useTls ? tls.connect({ host, port, timeout: 5000 }) : net.createConnection({ host, port, timeout: 5000 });
    const cmds = [
      `EHLO thittam.local`,
      ...(user && pass ? [`AUTH LOGIN`, Buffer.from(user).toString('base64'), Buffer.from(pass).toString('base64')] : []),
      `MAIL FROM:<${fromAddr}>`,
      `RCPT TO:<${msg.to}>`,
      `DATA`,
      `From: ${from}\r\nTo: ${msg.to}\r\nSubject: ${msg.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${msg.text}\r\n.`,
      `QUIT`,
    ];

    let step = -1;
    let done = false;
    const finish = (ok: boolean) => {
      if (!done) {
        done = true;
        socket.destroy();
        resolve(ok);
      }
    };

    socket.on('error', () => finish(false));
    socket.on('timeout', () => finish(false));
    socket.on('data', (chunk) => {
      const resp = chunk.toString('utf8');
      const code = Number.parseInt(resp.slice(0, 3), 10);
      if (code >= 400) {
        finish(false);
        return;
      }
      step += 1;
      if (step < cmds.length) {
        socket.write(`${cmds[step]}\r\n`);
      } else {
        finish(true);
      }
    });
  });
}

export async function sendAuthEmail(msg: MailMessage): Promise<{ delivered: boolean; mode: 'smtp' | 'dev-console' | 'unconfigured' }> {
  const hasSmtp = Boolean(process.env.SMTP_HOST?.trim());
  if (hasSmtp) {
    const ok = await sendRawSmtp(msg);
    if (ok) return { delivered: true, mode: 'smtp' };
    logger.warn('SMTP delivery failed', { toDomain: msg.to.split('@')[1], subject: msg.subject });
  }

  if (process.env.NODE_ENV !== 'production') {
    console.log(`[DEV MAIL] To: ${msg.to} | Subject: ${msg.subject}${msg.actionUrl ? ` | Link: ${msg.actionUrl}` : ''}`);
    return { delivered: true, mode: 'dev-console' };
  }

  logger.warn('SMTP is not configured in production; verification/invite email not sent', {
    subject: msg.subject,
    toDomain: msg.to.split('@')[1],
  });
  return { delivered: false, mode: 'unconfigured' };
}

export function getAppBaseUrl(req?: Request): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  if (req) {
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const proto = req.headers.get('x-forwarded-proto') || 'http';
    if (host) return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}
