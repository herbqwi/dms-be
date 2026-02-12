import type { SSEStreamingApi } from 'hono/streaming';

import { SSE } from '../../config/constants';
import { logger } from '../../config/logger';
import type { SSEEventMap, SSEEventType } from './types';

interface SSEClient {
  id: string;
  userId: string;
  organizationId: string;
  stream: SSEStreamingApi;
}

class SSEConnectionManager {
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

  removeClient(userId: string, organizationId: string, clientId: string): void {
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

  async send<T extends SSEEventType>(
    userId: string,
    organizationId: string,
    event: T,
    data: SSEEventMap[T]
  ): Promise<void> {
    const key = this.getKey(userId, organizationId);
    const clients = this.clients.get(key) || [];

    logger.debug(
      `[SSE] Sending event: type=${event}, userId=${userId}, clientCount=${clients.length}`
    );

    if (clients.length === 0) {
      logger.debug(`[SSE] No clients connected for userId=${userId}, orgId=${organizationId}`);
      return;
    }

    const failedClients: string[] = [];

    for (const client of clients) {
      try {
        await client.stream.writeSSE({
          event,
          data: JSON.stringify(data),
        });
        logger.debug(`[SSE] Event sent to client ${client.id}`);
      } catch (error) {
        logger.warn(
          `[SSE] Failed to send event to client ${client.id}, marking for removal: ${error}`
        );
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

  async sendToOrganization<T extends SSEEventType>(
    organizationId: string,
    event: T,
    data: SSEEventMap[T],
    excludeUserId?: string
  ): Promise<void> {
    const suffix = `:${organizationId}`;
    const payload = JSON.stringify(data);
    const failedClients: {
      userId: string;
      organizationId: string;
      clientId: string;
    }[] = [];

    let sentCount = 0;

    for (const [key, clients] of this.clients) {
      if (!key.endsWith(suffix)) continue;

      for (const client of clients) {
        if (excludeUserId && client.userId === excludeUserId) continue;

        try {
          await client.stream.writeSSE({ event, data: payload });
          sentCount++;
        } catch (error) {
          logger.warn(`[SSE] Failed to send org event to client ${client.id}: ${error}`);
          failedClients.push({
            userId: client.userId,
            organizationId: client.organizationId,
            clientId: client.id,
          });
        }
      }
    }

    logger.debug(
      `[SSE] Org broadcast: event=${event}, orgId=${organizationId}, sent=${sentCount}, failed=${failedClients.length}`
    );

    for (const failed of failedClients) {
      this.removeClient(failed.userId, failed.organizationId, failed.clientId);
    }
  }

  hasActiveConnections(userId: string, organizationId: string): boolean {
    const key = this.getKey(userId, organizationId);
    const clients = this.clients.get(key) || [];
    return clients.length > 0;
  }

  getKeepaliveInterval(): number {
    return SSE.KEEPALIVE_INTERVAL_MS;
  }

  private getTotalClientCount(): number {
    let count = 0;
    for (const clients of this.clients.values()) {
      count += clients.length;
    }
    return count;
  }

  private getKey(userId: string, organizationId: string): string {
    return `${userId}:${organizationId}`;
  }
}

export const sseConnectionManager = new SSEConnectionManager();
