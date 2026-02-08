import { createRoute } from '@hono/zod-openapi';

import { badRequestErrorSchema, unauthorizedErrorSchema } from '../../../lib/error-schema';
import {
  cashFlowQuerySchema,
  cashFlowResponseSchema,
  dashboardInitResponseSchema,
  kpiStatsResponseSchema,
  popularTreatmentsResponseSchema,
  salesStatsResponseSchema,
  stockOverviewResponseSchema,
  visitorStatsQuerySchema,
  visitorStatsResponseSchema,
} from './dashboard.schema';

const tags = ['Dashboard'];

export const getKpiStatsRoute = createRoute({
  method: 'get',
  path: '/stats',
  tags,
  summary: 'Get KPI statistics',
  description:
    'Returns KPI metrics including revenue, outstanding invoices, and active visits for the current dentist',
  responses: {
    200: {
      description: 'KPI statistics',
      content: {
        'application/json': {
          schema: kpiStatsResponseSchema,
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

export const getPopularTreatmentsRoute = createRoute({
  method: 'get',
  path: '/popular-treatments',
  tags,
  summary: 'Get popular treatments',
  description: 'Returns the most popular appointment titles for the current dentist',
  responses: {
    200: {
      description: 'Popular treatments',
      content: {
        'application/json': {
          schema: popularTreatmentsResponseSchema,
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

export const getVisitorStatsRoute = createRoute({
  method: 'get',
  path: '/visitor-stats',
  tags,
  summary: 'Get daily visitor statistics',
  description:
    'Returns daily visitor counts with returning vs new patient breakdown for the specified number of days',
  request: {
    query: visitorStatsQuerySchema,
  },
  responses: {
    200: {
      description: 'Daily visitor statistics',
      content: {
        'application/json': {
          schema: visitorStatsResponseSchema,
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

export const getCashFlowRoute = createRoute({
  method: 'get',
  path: '/cash-flow',
  tags,
  summary: 'Get cash flow statistics',
  description:
    'Returns aggregated payment amounts by period (weekly or monthly) for the last 12 periods',
  request: {
    query: cashFlowQuerySchema,
  },
  responses: {
    200: {
      description: 'Cash flow data',
      content: {
        'application/json': {
          schema: cashFlowResponseSchema,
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

export const getSalesStatsRoute = createRoute({
  method: 'get',
  path: '/sales-stats',
  tags,
  summary: 'Get dentist sales statistics',
  description:
    'Returns sales metrics for the current dentist: total sales and payment count this month, and total unpaid balance',
  responses: {
    200: {
      description: 'Sales statistics',
      content: {
        'application/json': {
          schema: salesStatsResponseSchema,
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

export const getStockOverviewRoute = createRoute({
  method: 'get',
  path: '/stock-overview',
  tags,
  summary: 'Get stock overview for dashboard',
  description:
    'Returns stock availability counts, critical (low/out-of-stock) items, and branch list for the organization',
  responses: {
    200: {
      description: 'Stock overview',
      content: {
        'application/json': {
          schema: stockOverviewResponseSchema,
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

export const getDashboardInitRoute = createRoute({
  method: 'get',
  path: '/init',
  tags,
  summary: 'Get combined dashboard initialization data',
  description:
    'Returns stats, cash flow (weekly), and popular treatments in a single response to reduce round trips on dashboard load',
  responses: {
    200: {
      description: 'Combined dashboard data',
      content: {
        'application/json': {
          schema: dashboardInitResponseSchema,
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
