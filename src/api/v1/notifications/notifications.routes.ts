import { OpenAPIHono } from '@hono/zod-openapi';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { sseManager } from '../../../lib/sse-manager';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  getNotificationsRoute,
  getUnreadCountRoute,
  markAllAsReadRoute,
  markAsReadRoute,
} from './notifications.openapi';
import { NotificationsService } from './notifications.service';

export const notificationsRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const notificationsService = new NotificationsService(db);

  app.use('*', requireAuth);

  app.openapi(getNotificationsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.NOTIFICATIONS_READ);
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
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.NOTIFICATIONS_READ);
    const userId = c.get('user')?.id ?? null;

    const count = await notificationsService.getUnreadCount(userId, organizationId);

    return c.json({ count }, 200);
  });

  app.openapi(markAsReadRoute, async (c) => {
    withOrganizationAndPermission(c, PERMISSIONS.NOTIFICATIONS_UPDATE);
    const userId = c.get('user')?.id ?? null;
    const params = c.req.valid('param');
    const notificationId = requireParam(params, 'notificationId');

    await notificationsService.markAsRead(notificationId, userId);

    return c.json({ success: true }, 200);
  });

  app.openapi(markAllAsReadRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.NOTIFICATIONS_UPDATE);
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

    const stream = new ReadableStream({
      start(controller) {
        sseManager.addClient(userId, organizationId, controller);

        const keepaliveInterval = setInterval(() => {
          sseManager.sendKeepalive(controller);
        }, sseManager.getKeepaliveInterval());

        const connected = sseManager['formatSSEMessage']('connected', {
          userId,
          organizationId,
          timestamp: Date.now(),
        });
        controller.enqueue(new TextEncoder().encode(connected));

        c.req.raw.signal.addEventListener('abort', () => {
          clearInterval(keepaliveInterval);
          sseManager.removeClient(userId, organizationId, controller);
          try {
            controller.close();
          } catch {
            // Already closed
          }
        });
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  });

  return app;
};
