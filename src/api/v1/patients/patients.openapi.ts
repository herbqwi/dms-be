import { createRoute, z } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  conflictErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import { createUuidParamSchema } from '../../../lib/schema-helpers';
import {
  createPatientSchema,
  patientDentistsResponseSchema,
  patientListResponseSchema,
  patientQuerySchema,
  patientResponseSchema,
  patientSummaryListResponseSchema,
  regenerateLinkResponseSchema,
  toothHistoryQuerySchema,
  toothHistoryResponseSchema,
  updatePatientSchema,
} from './patients.schema';

const tags = ['Patients'];

export const createPatientRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a new patient',
  description: 'Creates a new patient record in the active organization',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createPatientSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Patient created successfully',
      content: {
        'application/json': {
          schema: patientResponseSchema,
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
    409: {
      description: 'Patient with this custom ID already exists',
      content: { 'application/json': { schema: conflictErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getPatientsRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List patients',
  description: 'Retrieves a paginated list of patients in the active organization',
  request: {
    query: paginationQuerySchema.extend(patientQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of patients',
      content: {
        'application/json': {
          schema: patientListResponseSchema,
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

export const getPatientsSummaryRoute = createRoute({
  method: 'get',
  path: '/summary',
  tags,
  summary: 'List patients summary',
  description: 'Retrieves a lightweight list of patients for quick selection',
  request: {
    query: paginationQuerySchema.extend({
      search: z.string().optional(),
    }),
  },
  responses: {
    200: {
      description: 'List of patient summaries',
      content: {
        'application/json': {
          schema: patientSummaryListResponseSchema,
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

export const getPatientRoute = createRoute({
  method: 'get',
  path: '/{patientId}',
  tags,
  summary: 'Get patient details',
  description: 'Retrieves full details of a specific patient',
  request: {
    params: createUuidParamSchema('patientId'),
  },
  responses: {
    200: {
      description: 'Patient details',
      content: {
        'application/json': {
          schema: patientResponseSchema,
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
      description: 'Patient not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updatePatientRoute = createRoute({
  method: 'patch',
  path: '/{patientId}',
  tags,
  summary: 'Update patient',
  description: 'Updates an existing patient record',
  request: {
    params: createUuidParamSchema('patientId'),
    body: {
      content: {
        'application/json': {
          schema: updatePatientSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Patient updated successfully',
      content: {
        'application/json': {
          schema: patientResponseSchema,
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
      description: 'Patient not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
    409: {
      description: 'Patient with this custom ID already exists',
      content: { 'application/json': { schema: conflictErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deletePatientRoute = createRoute({
  method: 'delete',
  path: '/{patientId}',
  tags,
  summary: 'Archive patient',
  description: 'Archives a patient record and cancels future scheduled visits',
  request: {
    params: createUuidParamSchema('patientId'),
  },
  responses: {
    204: {
      description: 'Patient archived successfully',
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
      description: 'Patient not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const restorePatientRoute = createRoute({
  method: 'post',
  path: '/{patientId}/restore',
  tags,
  summary: 'Restore patient',
  description: 'Restores an archived patient record',
  request: {
    params: createUuidParamSchema('patientId'),
  },
  responses: {
    200: {
      description: 'Patient restored successfully',
      content: {
        'application/json': {
          schema: patientResponseSchema,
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
    404: {
      description: 'Patient not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getToothHistoryRoute = createRoute({
  method: 'get',
  path: '/{patientId}/tooth-history',
  tags,
  summary: 'Get tooth history',
  description:
    'Retrieves the treatment history for all teeth of a patient, aggregated from all visits',
  request: {
    params: createUuidParamSchema('patientId'),
    query: toothHistoryQuerySchema,
  },
  responses: {
    200: {
      description: 'Tooth history records',
      content: {
        'application/json': {
          schema: toothHistoryResponseSchema,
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
      description: 'Patient not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getPatientDentistsRoute = createRoute({
  method: 'get',
  path: '/{patientId}/dentists',
  tags,
  summary: 'Get patient dentists',
  description: 'Returns all dentists who have visits with this patient',
  request: {
    params: createUuidParamSchema('patientId'),
  },
  responses: {
    200: {
      description: 'List of dentists',
      content: {
        'application/json': {
          schema: patientDentistsResponseSchema,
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
      description: 'Patient not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const regenerateLinkRoute = createRoute({
  method: 'post',
  path: '/{patientId}/regenerate-link',
  tags,
  summary: 'Regenerate patient link code',
  description: 'Generates a new link code and QR token for a patient, invalidating the old ones',
  request: {
    params: createUuidParamSchema('patientId'),
  },
  responses: {
    200: {
      description: 'New link code and token',
      content: {
        'application/json': {
          schema: regenerateLinkResponseSchema,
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
      description: 'Patient not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
