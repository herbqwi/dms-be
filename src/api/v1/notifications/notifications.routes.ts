import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { getOrganizationId, requireParam } from '../../../lib/route-helpers';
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

    const [notifications, unreadCount] = await Promise.all([
      notificationsService.getNotifications(userId, organizationId, page, limit),
      notificationsService.getUnreadCount(userId, organizationId),
    ]);

    return c.json({ ...notifications, unreadCount }, 200);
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

  return app;
};
