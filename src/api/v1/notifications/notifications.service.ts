import { and, count, desc, eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { type NewNotification, notification } from '../../../db/schema';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { checkNotificationAccess } from './notifications.helpers';
import type { NotificationResponse } from './notifications.schema';

export class NotificationsService {
  constructor(private db: Database) {}

  async getNotifications(
    userId: string | null,
    organizationId: string | null,
    page: number,
    limit: number
  ): Promise<PaginatedResponse<NotificationResponse>> {
    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }
    if (!organizationId) {
      throw new BadRequestException('No active organization selected');
    }

    const offset = calculateOffset(page, limit);
    const whereClause = and(
      eq(notification.userId, userId),
      eq(notification.organizationId, organizationId)
    );

    const [notifications, totalResult] = await Promise.all([
      this.db.query.notification.findMany({
        where: whereClause,
        limit,
        offset,
        orderBy: [desc(notification.createdAt)],
      }),
      this.db.select({ count: count() }).from(notification).where(whereClause),
    ]);

    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(notifications, total, page, limit);
  }

  async getUnreadCount(userId: string | null, organizationId: string | null): Promise<number> {
    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }
    if (!organizationId) {
      throw new BadRequestException('No active organization selected');
    }

    const result = await this.db
      .select({ count: count() })
      .from(notification)
      .where(
        and(
          eq(notification.userId, userId),
          eq(notification.organizationId, organizationId),
          eq(notification.isRead, false)
        )
      );

    return result[0]?.count ?? 0;
  }

  async markAsRead(notificationId: string, userId: string | null): Promise<void> {
    await checkNotificationAccess(this.db, notificationId, userId);

    await this.db
      .update(notification)
      .set({ isRead: true })
      .where(eq(notification.id, notificationId));
  }

  async markAllAsRead(userId: string | null, organizationId: string | null): Promise<void> {
    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }
    if (!organizationId) {
      throw new BadRequestException('No active organization selected');
    }

    await this.db
      .update(notification)
      .set({ isRead: true })
      .where(
        and(
          eq(notification.userId, userId),
          eq(notification.organizationId, organizationId),
          eq(notification.isRead, false)
        )
      );
  }

  async createNotification(data: NewNotification): Promise<NotificationResponse> {
    const [newNotification] = await this.db.insert(notification).values(data).returning();

    if (!newNotification) {
      throw new BadRequestException('Failed to create notification');
    }

    return newNotification;
  }
}
