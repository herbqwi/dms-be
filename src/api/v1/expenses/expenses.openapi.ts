import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import { createUuidParamSchema } from '../../../lib/schema-helpers';
import {
  createExpenseSchema,
  expenseListResponseSchema,
  expenseQuerySchema,
  expenseResponseSchema,
} from './expenses.schema';

const tags = ['Expenses'];

export const getExpensesRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List expenses',
  description: 'Retrieves a paginated list of expenses in the active organization',
  request: {
    query: paginationQuerySchema.extend(expenseQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of expenses',
      content: {
        'application/json': {
          schema: expenseListResponseSchema,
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

export const getExpenseRoute = createRoute({
  method: 'get',
  path: '/{expenseId}',
  tags,
  summary: 'Get expense details',
  description: 'Retrieves full details of a specific expense including items',
  request: {
    params: createUuidParamSchema('expenseId'),
  },
  responses: {
    200: {
      description: 'Expense details',
      content: {
        'application/json': {
          schema: expenseResponseSchema,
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
      description: 'Access denied',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Expense not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const createExpenseRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a new expense',
  description: 'Creates a new expense in the active organization',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createExpenseSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Expense created successfully',
      content: {
        'application/json': {
          schema: expenseResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request - validation error or no active organization',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteExpenseRoute = createRoute({
  method: 'delete',
  path: '/{expenseId}',
  tags,
  summary: 'Delete expense',
  description: 'Deletes an expense',
  request: {
    params: createUuidParamSchema('expenseId'),
  },
  responses: {
    204: {
      description: 'Expense deleted successfully',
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
      description: 'Access denied',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Expense not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
