import { createRoute } from '@hono/zod-openapi';

import { authErrorResponses } from '../../../lib/error-schema';
import {
  plansResponseSchema,
  subscriptionInfoResponseSchema,
  usageResponseSchema,
} from './subscription.schema';

export const getSubscriptionRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['Subscription'],
  summary: 'Get current subscription info',
  description: 'Get the current subscription information for the active organization',
  responses: {
    200: {
      description: 'Subscription info retrieved successfully',
      content: {
        'application/json': {
          schema: subscriptionInfoResponseSchema,
        },
      },
    },
    ...authErrorResponses,
  },
});

export const getSubscriptionUsageRoute = createRoute({
  method: 'get',
  path: '/usage',
  tags: ['Subscription'],
  summary: 'Get subscription usage',
  description: 'Get detailed usage information for each limit category',
  responses: {
    200: {
      description: 'Usage info retrieved successfully',
      content: {
        'application/json': {
          schema: usageResponseSchema,
        },
      },
    },
    ...authErrorResponses,
  },
});

export const getPlansRoute = createRoute({
  method: 'get',
  path: '/plans',
  tags: ['Subscription'],
  summary: 'Get available plans',
  description: 'Get list of available subscription plans with their limits',
  responses: {
    200: {
      description: 'Plans retrieved successfully',
      content: {
        'application/json': {
          schema: plansResponseSchema,
        },
      },
    },
    ...authErrorResponses,
  },
});
