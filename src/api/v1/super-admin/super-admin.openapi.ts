import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import {
  changeSubscriptionRequestSchema,
  changeSubscriptionResponseSchema,
  clinicIdParamSchema,
  clinicsListResponseSchema,
  clinicsQuerySchema,
  paymentsListResponseSchema,
  paymentsQuerySchema,
  superAdminStatsResponseSchema,
  toggleSuperAdminResponseSchema,
  userChartQuerySchema,
  userChartResponseSchema,
  userIdParamSchema,
  usersListResponseSchema,
  usersQuerySchema,
} from './super-admin.schema';

const tags = ['Super Admin'];

export const getStatsRoute = createRoute({
  method: 'get',
  path: '/stats',
  tags,
  summary: 'Get system-wide statistics',
  description:
    'Returns system-wide KPI metrics including total users, free trial users, total patients, and total cash managed',
  responses: {
    200: {
      description: 'System-wide statistics',
      content: {
        'application/json': {
          schema: superAdminStatsResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - Super admin access required',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getUserChartRoute = createRoute({
  method: 'get',
  path: '/user-chart',
  tags,
  summary: 'Get user growth chart data',
  description:
    'Returns user registration counts aggregated by period (weekly or monthly) for the last 12 periods',
  request: {
    query: userChartQuerySchema,
  },
  responses: {
    200: {
      description: 'User growth chart data',
      content: {
        'application/json': {
          schema: userChartResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - Super admin access required',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getUsersRoute = createRoute({
  method: 'get',
  path: '/users',
  tags,
  summary: 'Get all users',
  description: 'Returns a paginated list of all users in the system',
  request: {
    query: usersQuerySchema,
  },
  responses: {
    200: {
      description: 'List of users',
      content: {
        'application/json': {
          schema: usersListResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - Super admin access required',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteUserRoute = createRoute({
  method: 'delete',
  path: '/users/{userId}',
  tags,
  summary: 'Delete a user',
  description: 'Permanently deletes a user from the system',
  request: {
    params: userIdParamSchema,
  },
  responses: {
    204: {
      description: 'User deleted successfully',
    },
    400: {
      description: 'Bad request',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - Super admin access required',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'User not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const toggleSuperAdminRoute = createRoute({
  method: 'patch',
  path: '/users/{userId}/toggle-super',
  tags,
  summary: 'Toggle super admin status',
  description: 'Toggles the super admin status of a user',
  request: {
    params: userIdParamSchema,
  },
  responses: {
    200: {
      description: 'Super admin status toggled',
      content: {
        'application/json': {
          schema: toggleSuperAdminResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - Super admin access required',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'User not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getClinicsRoute = createRoute({
  method: 'get',
  path: '/clinics',
  tags,
  summary: 'Get all clinics',
  description: 'Returns a paginated list of all clinics in the system',
  request: {
    query: clinicsQuerySchema,
  },
  responses: {
    200: {
      description: 'List of clinics',
      content: {
        'application/json': {
          schema: clinicsListResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - Super admin access required',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const changeSubscriptionRoute = createRoute({
  method: 'patch',
  path: '/clinics/{clinicId}/subscription',
  tags,
  summary: 'Change clinic subscription',
  description: 'Changes the subscription plan of a clinic',
  request: {
    params: clinicIdParamSchema,
    body: {
      content: {
        'application/json': {
          schema: changeSubscriptionRequestSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Subscription updated',
      content: {
        'application/json': {
          schema: changeSubscriptionResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - Super admin access required',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Clinic not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getPaymentsRoute = createRoute({
  method: 'get',
  path: '/payments',
  tags,
  summary: 'Get all payments',
  description: 'Returns a paginated list of all payments in the system with optional clinic filter',
  request: {
    query: paymentsQuerySchema,
  },
  responses: {
    200: {
      description: 'List of payments',
      content: {
        'application/json': {
          schema: paymentsListResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden - Super admin access required',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
