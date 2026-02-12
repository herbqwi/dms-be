import { createRoute } from '@hono/zod-openapi';

import { badRequestErrorSchema, unauthorizedErrorSchema } from '../../../lib/error-schema';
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
  summary: 'Get treasury balance',
  description:
    'Returns the treasury balance including total revenue, clinic revenue, and dentist payouts',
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
  },
  security: [{ cookieAuth: [] }],
});

export const getTreasurySummaryRoute = createRoute({
  method: 'get',
  path: '/summary',
  tags,
  summary: 'Get treasury summary',
  description:
    'Returns a comprehensive treasury summary including revenue breakdown, dentist earnings, and recent transactions',
  request: {
    query: treasuryQuerySchema,
  },
  responses: {
    200: {
      description: 'Treasury summary',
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
  },
  security: [{ cookieAuth: [] }],
});
