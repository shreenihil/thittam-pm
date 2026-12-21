import net from 'net';
import tls from 'tls';
import { env } from './env';
import { logger } from './logger';

/**
 * Lightweight optional Redis RESP client (zero external dependencies).
 * Falls back gracefully to null/in-memory when REDIS_URL is unset or unreachable.
 */

interface RedisUrlParts {
  host: string;
  port: number;
  password?: string;
  useTls: boolean;
}

function parseRedisUrl(raw: string): RedisUrlParts | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') return null;
    return {
      host: parsed.hostname || '127.0.0.1',
      port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      useTls: parsed.protocol === 'rediss:',
    };
  } catch {
    return null;
  }
}

function encodeResp(args: string[]): string {
  const parts = [`*${args.length}\r\n`];
  for (const arg of args) {
    const buf = Buffer.from(arg, 'utf8');
    parts.push(`$${buf.length}\r\n${arg}\r\n`);
  }
  return parts.join('');
}

export async function runRedisCommand(args: string[], timeoutMs = 500): Promise<string | null> {
  const redisUrl = env.redisUrl;
  if (!redisUrl) return null;

  const parts = parseRedisUrl(redisUrl);
  if (!parts) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: string | null) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(val);
      }
    };

    const socket = parts.useTls
      ? tls.connect({ host: parts.host, port: parts.port, timeout: timeoutMs })
      : net.createConnection({ host: parts.host, port: parts.port, timeout: timeoutMs });

    const timer = setTimeout(() => finish(null), timeoutMs);
    timer.unref?.();

    let buffer = '';
    let sentMain = false;

    socket.on('error', () => {
      clearTimeout(timer);
      finish(null);
    });

    socket.on('timeout', () => {
      clearTimeout(timer);
      finish(null);
    });

    socket.on('connect', () => {
      if (parts.password) {
        socket.write(encodeResp(['AUTH', parts.password]));
      } else {
        sentMain = true;
        socket.write(encodeResp(args));
      }
    });

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (!buffer.includes('\r\n')) return;

      if (!sentMain) {
        // AUTH reply received
        if (buffer.startsWith('-')) {
          clearTimeout(timer);
          logger.warn('Redis AUTH rejected, falling back to in-memory');
          finish(null);
          return;
        }
        buffer = '';
        sentMain = true;
        socket.write(encodeResp(args));
        return;
      }

      clearTimeout(timer);
      if (buffer.startsWith('-')) {
        finish(null);
      } else {
        finish(buffer.trim());
      }
    });
  });
}

export async function redisIncrWithExpiry(key: string, windowSeconds: number): Promise<number | null> {
  if (!env.redisUrl) return null;
  const reply = await runRedisCommand(['INCR', key]);
  if (!reply || !reply.startsWith(':')) return null;
  const count = Number.parseInt(reply.slice(1), 10);
  if (!Number.isFinite(count)) return null;
  if (count === 1) {
    await runRedisCommand(['EXPIRE', key, String(Math.max(1, Math.ceil(windowSeconds)))]);
  }
  return count;
}

export function isRedisConfigured(): boolean {
  return Boolean(env.redisUrl);
}
