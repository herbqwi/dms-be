import type { NotificationResponse } from '../api/v1/notifications/notifications.schema';
import { NOTIFICATION } from '../config/constants';
import { logger } from '../config/logger';

type SSEClient = {
  userId: string;
  organizationId: string;
  controller: ReadableStreamDefaultController;
};

class SSEManager {
  private clients: Map<string, SSEClient[]> = new Map();

  addClient(userId: string, organizationId: string, controller: ReadableStreamDefaultController) {
    const key = this.getKey(userId, organizationId);
    const existing = this.clients.get(key) || [];
    existing.push({ userId, organizationId, controller });
    this.clients.set(key, existing);
    logger.debug(
      `[SSE] Client connected: userId=${userId}, orgId=${organizationId}, totalClients=${this.getTotalClientCount()}`
    );
  }

  removeClient(
    userId: string,
    organizationId: string,
    controller: ReadableStreamDefaultController
  ) {
    const key = this.getKey(userId, organizationId);
    const existing = this.clients.get(key) || [];
    const filtered = existing.filter((client) => client.controller !== controller);
    if (filtered.length === 0) {
      this.clients.delete(key);
    } else {
      this.clients.set(key, filtered);
    }
    logger.debug(
      `[SSE] Client disconnected: userId=${userId}, orgId=${organizationId}, totalClients=${this.getTotalClientCount()}`
    );
  }

  broadcast(userId: string, organizationId: string, notification: NotificationResponse) {
    const key = this.getKey(userId, organizationId);
    const clients = this.clients.get(key) || [];

    logger.debug(
      `[SSE] Broadcasting notification: type=${notification.type}, userId=${userId}, clientCount=${clients.length}`
    );

    if (clients.length === 0) {
      logger.debug(`[SSE] No clients connected for userId=${userId}, orgId=${organizationId}`);
      return;
    }

    const message = this.formatMessage('notification', notification);

    for (const client of clients) {
      try {
        client.controller.enqueue(new TextEncoder().encode(message));
        logger.debug(`[SSE] Notification sent successfully to client`);
      } catch (error) {
        logger.warn(`[SSE] Failed to send notification to client, removing: ${error}`);
        this.removeClient(userId, organizationId, client.controller);
      }
    }
  }

  private getTotalClientCount(): number {
    let count = 0;
    for (const clients of this.clients.values()) {
      count += clients.length;
    }
    return count;
  }

  sendKeepalive(controller: ReadableStreamDefaultController): boolean {
    try {
      const message = this.formatMessage('keepalive', { timestamp: Date.now() });
      controller.enqueue(new TextEncoder().encode(message));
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

  formatMessage(event: string, data: unknown): string {
    return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  }

  private getKey(userId: string, organizationId: string): string {
    return `${userId}:${organizationId}`;
  }

  getKeepaliveInterval(): number {
    return NOTIFICATION.SSE_KEEPALIVE_INTERVAL_MS;
  }
}

export const sseManager = new SSEManager();
