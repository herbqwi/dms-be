import { streamSSE } from 'hono/streaming';

import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { getOrganizationId, requireParam } from '../../../lib/route-helpers';
import { sseManager } from '../../../lib/sse-manager';
import { requireAuth } from '../../../middlewares/auth';
import {
  getNotificationsRoute,
  getUnreadCountRoute,
  markAllAsReadRoute,
  markAsReadRoute,
} from './notifications.openapi';
import { NotificationsService } from './notifications.service';

export const notificationsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const notificationsService = new NotificationsService(db);

  app.use('*', requireAuth);

  app.openapi(getNotificationsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const userId = c.get('user')?.id ?? null;
    const { page, limit } = c.req.valid('query');

    const notifications = await notificationsService.getNotifications(
      userId,
      organizationId,
      page,
      limit
    );

    return c.json(notifications, 200);
  });

  app.openapi(getUnreadCountRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const userId = c.get('user')?.id ?? null;

    const count = await notificationsService.getUnreadCount(userId, organizationId);

    return c.json({ count }, 200);
  });

  app.openapi(markAsReadRoute, async (c) => {
    getOrganizationId(c);
    const userId = c.get('user')?.id ?? null;
    const params = c.req.valid('param');
    const notificationId = requireParam(params, 'notificationId');

    await notificationsService.markAsRead(notificationId, userId);

    return c.json({ success: true }, 200);
  });

  app.openapi(markAllAsReadRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const userId = c.get('user')?.id ?? null;

    await notificationsService.markAllAsRead(userId, organizationId);

    return c.json({ success: true }, 200);
  });

  app.get('/stream', requireAuth, async (c) => {
    const userId = c.get('user')?.id;
    const organizationId = c.get('activeOrganizationId');

    if (!userId || !organizationId) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    const bunServer = (globalThis as unknown as { __bunServer?: ReturnType<typeof Bun.serve> }).__bunServer;
    if (bunServer) {
      bunServer.timeout(c.req.raw, 0);
    }

    return streamSSE(c, async (stream) => {
      const clientId = sseManager.addClient(userId, organizationId, stream);
      let keepaliveInterval: ReturnType<typeof setInterval> | null = null;

      stream.onAbort(() => {
        if (keepaliveInterval) {
          clearInterval(keepaliveInterval);
          keepaliveInterval = null;
        }
        sseManager.removeClient(userId, organizationId, clientId);
      });

      await stream.writeSSE({
        event: 'connected',
        data: JSON.stringify({ userId, organizationId, timestamp: Date.now() }),
      });

      keepaliveInterval = setInterval(async () => {
        const success = await sseManager.sendKeepalive(stream);
        if (!success && keepaliveInterval) {
          clearInterval(keepaliveInterval);
          keepaliveInterval = null;
          sseManager.removeClient(userId, organizationId, clientId);
        }
      }, sseManager.getKeepaliveInterval());

      await new Promise<void>((resolve) => {
        stream.onAbort(() => resolve());
      });
    });
  });

  return app;
};
