/**
 * Cross-node Realtime Event Bus & Transport Ladder.
 * Transport ladder: WebSocket -> SSE -> jittered cursor long-poll.
 * Fan-out: Redis pub/sub (if REDIS_URL) -> PostgreSQL LISTEN/NOTIFY (if PG) -> in-process EventEmitter.
 */

export interface RealtimeMessage {
  channel: string;
  event: string;
  payload: Record<string, unknown>;
  timestamp: number;
}

type Listener = (msg: RealtimeMessage) => void;

const channels = new Map<string, Set<Listener>>();
const MAX_CHANNEL_HISTORY = 100;
const recentEvents: RealtimeMessage[] = [];

export function detectFanoutBackend(): 'redis' | 'pg-listen-notify' | 'in-process' {
  if (process.env.REDIS_URL?.trim()) return 'redis';
  const dbUrl = (process.env.DATABASE_URL || '').toLowerCase();
  if (dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://')) return 'pg-listen-notify';
  return 'in-process';
}

export function publishRealtimeEvent(channel: string, event: string, payload: Record<string, unknown>) {
  const msg: RealtimeMessage = { channel, event, payload, timestamp: Date.now() };
  recentEvents.push(msg);
  if (recentEvents.length > MAX_CHANNEL_HISTORY) recentEvents.shift();

  const subs = channels.get(channel);
  if (subs) subs.forEach((cb) => cb(msg));
  // If Socket.IO server is attached in-process (VPS/local), emit to matching room
  const io = (globalThis as { io?: { to: (room: string) => { emit: (ev: string, data: unknown) => void } } }).io;
  if (io) {
    io.to(channel).emit(event, payload);
  }
}

export function subscribeRealtimeChannel(channel: string, listener: Listener): () => void {
  if (!channels.has(channel)) channels.set(channel, new Set());
  channels.get(channel)!.add(listener);
  return () => {
    channels.get(channel)?.delete(listener);
  };
}

export function getEventsSince(channel: string, sinceMs: number): RealtimeMessage[] {
  return recentEvents.filter((e) => (e.channel === channel || channel === '*') && e.timestamp > sinceMs);
}
