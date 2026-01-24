import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  forbiddenErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import {
  treasuryBalanceResponseSchema,
  treasuryQuerySchema,
  treasurySummaryResponseSchema,
} from './treasury.schema';

const tags = ['Treasury'];

export const getTreasuryBalanceRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'Get clinic treasury balance',
  description:
    'Returns the clinic treasury balance calculated from all payments minus dentist commissions. Requires treasury:read permission (admin/owner only).',
  request: {
    query: treasuryQuerySchema,
  },
  responses: {
    200: {
      description: 'Treasury balance',
      content: {
        'application/json': {
          schema: treasuryBalanceResponseSchema,
        },
      },
    },
    400: {
      description: 'No active organization selected',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - insufficient permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getTreasurySummaryRoute = createRoute({
  method: 'get',
  path: '/summary',
  tags,
  summary: 'Get detailed treasury summary',
  description:
    'Returns detailed treasury breakdown including per-dentist earnings and recent transactions. Requires treasury:read permission (admin/owner only).',
  request: {
    query: treasuryQuerySchema,
  },
  responses: {
    200: {
      description: 'Treasury summary with dentist breakdown',
      content: {
        'application/json': {
          schema: treasurySummaryResponseSchema,
        },
      },
    },
    400: {
      description: 'No active organization selected',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - insufficient permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
