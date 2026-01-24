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

    let keepaliveInterval: ReturnType<typeof setInterval> | null = null;
    let isCleanedUp = false;

    const cleanup = (controller: ReadableStreamDefaultController) => {
      if (isCleanedUp) return;
      isCleanedUp = true;
      if (keepaliveInterval) {
        clearInterval(keepaliveInterval);
        keepaliveInterval = null;
      }
      sseManager.removeClient(userId, organizationId, controller);
      try {
        controller.close();
      } catch {
        void 0;
      }
    };

    const stream = new ReadableStream({
      start(controller) {
        sseManager.addClient(userId, organizationId, controller);

        keepaliveInterval = setInterval(() => {
          const success = sseManager.sendKeepalive(controller);
          if (!success) {
            cleanup(controller);
          }
        }, sseManager.getKeepaliveInterval());

        const connected = sseManager.formatMessage('connected', {
          userId,
          organizationId,
          timestamp: Date.now(),
        });
        controller.enqueue(new TextEncoder().encode(connected));

        c.req.raw.signal.addEventListener('abort', () => cleanup(controller));
      },
      cancel() {
        if (keepaliveInterval) {
          clearInterval(keepaliveInterval);
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });

  return app;
};
