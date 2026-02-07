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
  createExportJobSchema,
  exportJobListResponseSchema,
  exportJobQuerySchema,
  exportJobResponseSchema,
} from './exports.schema';

const tags = ['Exports'];

export const createExportJobRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create export job',
  description: 'Creates a new asynchronous export job for payments or invoices.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createExportJobSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Export job created successfully',
      content: {
        'application/json': {
          schema: exportJobResponseSchema,
        },
      },
    },
    400: {
      description: 'Invalid request body',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Insufficient permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getExportJobsRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List export jobs',
  description: 'Retrieves paginated export job history in the active organization.',
  request: {
    query: paginationQuerySchema.extend(exportJobQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of export jobs',
      content: {
        'application/json': {
          schema: exportJobListResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Insufficient permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getExportJobRoute = createRoute({
  method: 'get',
  path: '/{exportId}',
  tags,
  summary: 'Get export job',
  description: 'Retrieves a single export job by ID.',
  request: {
    params: createUuidParamSchema('exportId'),
  },
  responses: {
    200: {
      description: 'Export job details',
      content: {
        'application/json': {
          schema: exportJobResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Insufficient permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Export job not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const cancelExportJobRoute = createRoute({
  method: 'post',
  path: '/{exportId}/cancel',
  tags,
  summary: 'Cancel export job',
  description: 'Best-effort cancellation of an export job.',
  request: {
    params: createUuidParamSchema('exportId'),
  },
  responses: {
    200: {
      description: 'Export job cancellation requested',
      content: {
        'application/json': {
          schema: exportJobResponseSchema,
        },
      },
    },
    400: {
      description: 'Job cannot be cancelled',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Insufficient permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Export job not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const downloadExportJobRoute = createRoute({
  method: 'get',
  path: '/{exportId}/download',
  tags,
  summary: 'Download exported file',
  description: 'Downloads the generated export file for a completed export job.',
  request: {
    params: createUuidParamSchema('exportId'),
  },
  responses: {
    200: {
      description: 'Export file stream',
    },
    400: {
      description: 'Export job is not ready for download',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Insufficient permissions',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Export job or file not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
