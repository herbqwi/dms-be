import { streamSSE } from 'hono/streaming';

import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { sseConnectionManager } from '../../../lib/sse';
import { requireAuth } from '../../../middlewares/auth';

export const sseRoutes = (_db: Database) => {
  const app = createOpenAPIRouter();

  app.get('/stream', requireAuth, async (c) => {
    const userId = c.get('user')?.id;
    const organizationId = c.get('activeOrganizationId');

    if (!userId || !organizationId) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const bunServer = (
      globalThis as unknown as {
        __bunServer?: ReturnType<typeof Bun.serve>;
      }
    ).__bunServer;
    if (bunServer) {
      bunServer.timeout(c.req.raw, 0);
    }

    return streamSSE(c, async (stream) => {
      const clientId = sseConnectionManager.addClient(userId, organizationId, stream);
      let keepaliveInterval: ReturnType<typeof setInterval> | null = null;

      stream.onAbort(() => {
        if (keepaliveInterval) {
          clearInterval(keepaliveInterval);
          keepaliveInterval = null;
        }
        sseConnectionManager.removeClient(userId, organizationId, clientId);
      });

      await stream.writeSSE({
        event: 'connected',
        data: JSON.stringify({
          userId,
          organizationId,
          timestamp: Date.now(),
        }),
      });

      keepaliveInterval = setInterval(async () => {
        const success = await sseConnectionManager.sendKeepalive(stream);
        if (!success && keepaliveInterval) {
          clearInterval(keepaliveInterval);
          keepaliveInterval = null;
          sseConnectionManager.removeClient(userId, organizationId, clientId);
        }
      }, sseConnectionManager.getKeepaliveInterval());

      await new Promise<void>((resolve) => {
        stream.onAbort(() => resolve());
      });
    });
  });

  return app;
};
