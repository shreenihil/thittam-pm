import { NextResponse } from 'next/server';
import { getAuthSession } from '@/lib/auth';
import { subscribeRealtimeChannel } from '@/lib/realtime-bus';
import { getHostCapabilities } from '@/lib/capabilities';

export const dynamic = 'force-dynamic';

/**
 * Server-Sent Events (SSE) fallback transport for the WebSocket -> SSE -> long-poll ladder.
 * Automatically closes cleanly before the host's max request timeout so proxies never stall.
 */
export async function GET(req: Request) {
  const session = await getAuthSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const caps = getHostCapabilities();
  const maxMs = Math.max(15_000, (caps.maxRequestSeconds - 5) * 1000);
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // stream closed
        }
      };

      send('ready', { transport: 'sse', reconnectBeforeMs: maxMs });
      const unsub = subscribeRealtimeChannel(`user:${session.id}`, (msg) => send(msg.event, msg.payload));
      const heartbeat = setInterval(() => send('ping', { ts: Date.now() }), 15_000);
      const closeTimer = setTimeout(() => {
        send('reconnect', { reason: 'host_cap_rotation' });
        cleanup();
        try { controller.close(); } catch {}
      }, maxMs);

      const cleanup = () => {
        clearInterval(heartbeat);
        clearTimeout(closeTimer);
        unsub();
      };
      req.signal.addEventListener('abort', cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
