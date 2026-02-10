import type { NotificationResponse } from '../../api/v1/notifications/notifications.schema';
import { logger } from '../../config/logger';
import { sseConnectionManager } from './manager';

export async function broadcastNotification(
  userId: string,
  organizationId: string,
  notification: NotificationResponse
): Promise<void> {
  try {
    await sseConnectionManager.send(userId, organizationId, 'notification', notification);
  } catch (error) {
    logger.error('[SSE] Failed to broadcast notification', {
      userId,
      organizationId,
      notificationType: notification.type,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function broadcastPermissionChanged(
  userId: string,
  organizationId: string
): Promise<void> {
  try {
    await sseConnectionManager.send(userId, organizationId, 'permission_changed', {
      timestamp: Date.now(),
    });
  } catch (error) {
    logger.error('[SSE] Failed to broadcast permission_changed', {
      userId,
      organizationId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function broadcastDataInvalidation(
  userId: string,
  organizationId: string,
  entity: string,
  action: 'created' | 'updated' | 'deleted',
  id?: string
): Promise<void> {
  try {
    await sseConnectionManager.send(userId, organizationId, 'data_invalidate', {
      entity,
      action,
      id,
    });
  } catch (error) {
    logger.error('[SSE] Failed to broadcast data_invalidate', {
      userId,
      organizationId,
      entity,
      action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function broadcastDataInvalidationToOrganization(
  organizationId: string,
  entity: string,
  action: 'created' | 'updated' | 'deleted',
  id?: string,
  excludeUserId?: string
): Promise<void> {
  try {
    await sseConnectionManager.sendToOrganization(
      organizationId,
      'data_invalidate',
      { entity, action, id },
      excludeUserId
    );
  } catch (error) {
    logger.error('[SSE] Failed to broadcast data_invalidate to organization', {
      organizationId,
      entity,
      action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
