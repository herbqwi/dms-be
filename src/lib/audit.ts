import type { Context } from 'hono';

import { logger } from '../config/logger';
import type { Database } from '../db';
import { type AuditAction, auditLog, type NewAuditLog } from '../db/schema';

export interface AuditContext {
  organizationId?: string | null;
  userId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface AuditEntry {
  action: AuditAction;
  entityType: string;
  entityId?: string;
  changes?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export const extractAuditContext = (c: Context): AuditContext => {
  return {
    organizationId: c.get('activeOrganizationId') || null,
    userId: c.get('user')?.id || null,
    ipAddress:
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || null,
    userAgent: c.req.header('user-agent') || null,
  };
};

export const createAuditLogger = (db: Database, context: AuditContext) => {
  const logAsync = async (entry: AuditEntry): Promise<void> => {
    try {
      const record: NewAuditLog = {
        organizationId: context.organizationId || undefined,
        userId: context.userId || undefined,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId || undefined,
        changes: entry.changes || undefined,
        metadata: entry.metadata || undefined,
        ipAddress: context.ipAddress || undefined,
        userAgent: context.userAgent || undefined,
      };

      await db.insert(auditLog).values(record);
    } catch (error) {
      // Audit logging should never block core operations
      logger.error('Failed to write audit log', {
        error: error instanceof Error ? error.message : String(error),
        entry,
      });
    }
  };

  return {
    log(entry: AuditEntry): void {
      // Fire-and-forget - don't await
      void logAsync(entry);
    },

    logCreate(entityType: string, entityId: string, data?: Record<string, unknown>): void {
      this.log({
        action: 'create',
        entityType,
        entityId,
        changes: data ? { after: data } : undefined,
      });
    },

    logUpdate(
      entityType: string,
      entityId: string,
      before: Record<string, unknown>,
      after: Record<string, unknown>
    ): void {
      this.log({
        action: 'update',
        entityType,
        entityId,
        changes: { before, after },
      });
    },

    logDelete(entityType: string, entityId: string, data?: Record<string, unknown>): void {
      this.log({
        action: 'delete',
        entityType,
        entityId,
        changes: data ? { before: data } : undefined,
      });
    },
  };
};

export type AuditLogger = ReturnType<typeof createAuditLogger>;
