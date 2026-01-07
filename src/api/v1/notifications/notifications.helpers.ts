import { eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { notification } from '../../../db/schema';
import { ForbiddenException, NotFoundException } from '../../../lib/exceptions';

export async function checkNotificationAccess(
  db: Database,
  notificationId: string,
  userId: string | null
): Promise<void> {
  if (!userId) {
    throw new ForbiddenException('User not authenticated');
  }

  const existingNotification = await db.query.notification.findFirst({
    where: (notifications, { eq: eqOp }) => eqOp(notifications.id, notificationId),
    columns: { id: true, userId: true },
  });

  if (!existingNotification) {
    throw new NotFoundException('Notification not found');
  }

  if (existingNotification.userId !== userId) {
    throw new ForbiddenException('You do not have access to this notification');
  }
}

export async function getNotificationById(db: Database, notificationId: string) {
  return db.query.notification.findFirst({
    where: eq(notification.id, notificationId),
  });
}
