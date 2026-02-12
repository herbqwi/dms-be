import type { NotificationResponse } from '../../api/v1/notifications/notifications.schema';

export interface SSEEventMap {
  connected: { userId: string; organizationId: string; timestamp: number };
  notification: NotificationResponse;
  permission_changed: { timestamp: number };
  data_invalidate: {
    entity: string;
    action: 'created' | 'updated' | 'deleted';
    id?: string;
  };
}

export type SSEEventType = keyof SSEEventMap;
