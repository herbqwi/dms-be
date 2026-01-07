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
  createPatientAttachmentSchema,
  patientAttachmentListResponseSchema,
  patientAttachmentQuerySchema,
  patientAttachmentResponseSchema,
  updatePatientAttachmentSchema,
} from './patient-attachments.schema';

const tags = ['Patient Attachments'];

export const createPatientAttachmentRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a patient attachment record',
  description: 'Creates a new attachment record after file upload to S3',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createPatientAttachmentSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Attachment created successfully',
      content: {
        'application/json': {
          schema: patientAttachmentResponseSchema,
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
    403: {
      description: 'Access denied',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getPatientAttachmentsRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List patient attachments',
  description: 'Retrieves a paginated list of attachments for a patient',
  request: {
    query: paginationQuerySchema.extend(patientAttachmentQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of attachments',
      content: {
        'application/json': {
          schema: patientAttachmentListResponseSchema,
        },
      },
    },
    400: {
      description: 'No active organization selected or missing patientId',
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
  },
  security: [{ cookieAuth: [] }],
});

export const getPatientAttachmentRoute = createRoute({
  method: 'get',
  path: '/{attachmentId}',
  tags,
  summary: 'Get attachment details',
  description: 'Retrieves details of a specific attachment',
  request: {
    params: createUuidParamSchema('attachmentId'),
  },
  responses: {
    200: {
      description: 'Attachment details',
      content: {
        'application/json': {
          schema: patientAttachmentResponseSchema,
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
      description: 'Attachment not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updatePatientAttachmentRoute = createRoute({
  method: 'patch',
  path: '/{attachmentId}',
  tags,
  summary: 'Update attachment',
  description: 'Updates an existing attachment record (notes only)',
  request: {
    params: createUuidParamSchema('attachmentId'),
    body: {
      content: {
        'application/json': {
          schema: updatePatientAttachmentSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Attachment updated successfully',
      content: {
        'application/json': {
          schema: patientAttachmentResponseSchema,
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
      description: 'Access denied',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Attachment not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deletePatientAttachmentRoute = createRoute({
  method: 'delete',
  path: '/{attachmentId}',
  tags,
  summary: 'Delete attachment',
  description: 'Deletes an attachment record and its file from storage',
  request: {
    params: createUuidParamSchema('attachmentId'),
  },
  responses: {
    204: {
      description: 'Attachment deleted successfully',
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
      description: 'Attachment not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
