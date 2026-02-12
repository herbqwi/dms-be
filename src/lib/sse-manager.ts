import type { SSEStreamingApi } from 'hono/streaming';

import type { NotificationResponse } from '../api/v1/notifications/notifications.schema';
import { NOTIFICATION } from '../config/constants';
import { logger } from '../config/logger';

type SSEClient = {
  id: string;
  userId: string;
  organizationId: string;
  stream: SSEStreamingApi;
};

class SSEManager {
  private clients: Map<string, SSEClient[]> = new Map();
  private clientIdCounter = 0;

  addClient(userId: string, organizationId: string, stream: SSEStreamingApi): string {
    const key = this.getKey(userId, organizationId);
    const clientId = `client_${++this.clientIdCounter}`;
    const existing = this.clients.get(key) || [];
    existing.push({ id: clientId, userId, organizationId, stream });
    this.clients.set(key, existing);
    logger.debug(
      `[SSE] Client connected: clientId=${clientId}, userId=${userId}, orgId=${organizationId}, totalClients=${this.getTotalClientCount()}`
    );
    return clientId;
  }

  removeClient(userId: string, organizationId: string, clientId: string) {
    const key = this.getKey(userId, organizationId);
    const existing = this.clients.get(key) || [];
    const filtered = existing.filter((client) => client.id !== clientId);
    if (filtered.length === 0) {
      this.clients.delete(key);
    } else {
      this.clients.set(key, filtered);
    }
    logger.debug(
      `[SSE] Client disconnected: clientId=${clientId}, userId=${userId}, orgId=${organizationId}, totalClients=${this.getTotalClientCount()}`
    );
  }

  async broadcast(userId: string, organizationId: string, notification: NotificationResponse) {
    const key = this.getKey(userId, organizationId);
    const clients = this.clients.get(key) || [];

    logger.debug(
      `[SSE] Broadcasting notification: type=${notification.type}, userId=${userId}, clientCount=${clients.length}`
    );

    if (clients.length === 0) {
      logger.debug(`[SSE] No clients connected for userId=${userId}, orgId=${organizationId}`);
      return;
    }

    const failedClients: string[] = [];

    for (const client of clients) {
      try {
        await client.stream.writeSSE({
          event: 'notification',
          data: JSON.stringify(notification),
        });
        logger.debug(`[SSE] Notification sent successfully to client ${client.id}`);
      } catch (error) {
        logger.warn(`[SSE] Failed to send notification to client ${client.id}, marking for removal: ${error}`);
        failedClients.push(client.id);
      }
    }

    for (const clientId of failedClients) {
      this.removeClient(userId, organizationId, clientId);
    }
  }

  async broadcastDataInvalidationToOrganization(
    organizationId: string,
    excludeUserId: string,
    payload: { entity: string; action: string; id?: string }
  ) {
    const eventData = {
      ...payload,
      timestamp: Date.now(),
    };

    const failedClients: { userId: string; clientId: string }[] = [];

    for (const [, clients] of this.clients) {
      for (const client of clients) {
        if (client.organizationId !== organizationId) continue;
        if (client.userId === excludeUserId) continue;

        try {
          await client.stream.writeSSE({
            event: 'data_invalidate',
            data: JSON.stringify(eventData),
          });
        } catch (error) {
          logger.warn(`[SSE] Failed to send data_invalidate to client ${client.id}: ${error}`);
          failedClients.push({ userId: client.userId, clientId: client.id });
        }
      }
    }

    for (const { userId, clientId } of failedClients) {
      this.removeClient(userId, organizationId, clientId);
    }
  }

  private getTotalClientCount(): number {
    let count = 0;
    for (const clients of this.clients.values()) {
      count += clients.length;
    }
    return count;
  }

  async sendKeepalive(stream: SSEStreamingApi): Promise<boolean> {
    try {
      await stream.writeSSE({
        event: 'keepalive',
        data: JSON.stringify({ timestamp: Date.now() }),
      });
      return true;
    } catch (error) {
      logger.warn(`[SSE] Keepalive failed: ${error}`);
      return false;
    }
  }

  hasActiveConnections(userId: string, organizationId: string): boolean {
    const key = this.getKey(userId, organizationId);
    const clients = this.clients.get(key) || [];
    return clients.length > 0;
  }

  private getKey(userId: string, organizationId: string): string {
    return `${userId}:${organizationId}`;
  }

  getKeepaliveInterval(): number {
    return NOTIFICATION.SSE_KEEPALIVE_INTERVAL_MS;
  }
}

export const sseManager = new SSEManager();
