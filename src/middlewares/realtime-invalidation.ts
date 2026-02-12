import { createMiddleware } from 'hono/factory';

import { logger } from '../config/logger';
import { sseConnectionManager } from '../lib/sse';
import type { AppVariables } from '../types/hono';

const INVALIDATION_ENTITIES = new Set([
  'patients',
  'visits',
  'appointments',
  'invoices',
  'stock',
  'branches',
  'treatments',
  'dentists',
  'expenses',
  'allergies',
  'patient-attachments',
  'exports',
  'notifications',
]);

const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

function extractEntityFromPath(path: string): string | null {
  const match = path.match(/^\/api\/v1\/([a-z-]+)/);
  const entity = match?.[1] ?? null;
  if (!entity || !INVALIDATION_ENTITIES.has(entity)) return null;
  return entity;
}

function extractActionFromMethod(method: string): string {
  switch (method) {
    case 'POST':
      return 'create';
    case 'PATCH':
    case 'PUT':
      return 'update';
    case 'DELETE':
      return 'delete';
    default:
      return 'unknown';
  }
}

function extractEntityIdFromPath(path: string): string | undefined {
  const segments = path.split('/');
  const entityIndex = segments.indexOf('v1') + 2;
  const idSegment = segments[entityIndex];
  if (idSegment && /^[a-zA-Z0-9_-]+$/.test(idSegment) && idSegment.length > 1) {
    return idSegment;
  }
  return undefined;
}

export const realtimeInvalidation = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
  await next();

  const method = c.req.method;
  if (!WRITE_METHODS.has(method)) return;

  const status = c.res.status;
  if (status < 200 || status >= 300) return;

  const userId = c.get('user')?.id;
  const organizationId = c.get('activeOrganizationId');
  if (!userId || !organizationId) return;

  const entity = extractEntityFromPath(c.req.path);
  if (!entity) return;

  const action = extractActionFromMethod(method);
  const id = extractEntityIdFromPath(c.req.path);

  logger.debug(
    `[Realtime] Broadcasting data_invalidate: entity=${entity}, action=${action}, orgId=${organizationId}`
  );

  void sseConnectionManager.broadcastDataInvalidationToOrganization(
    organizationId,
    userId,
    { entity, action, id }
  );
});
