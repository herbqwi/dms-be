import { createRoute, z } from '@hono/zod-openapi';

import { authErrorResponses, commonErrorResponses } from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import {
  createTreatmentSchema,
  treatmentListResponseSchema,
  treatmentQuerySchema,
  treatmentResponseSchema,
  treatmentsSummaryResponseSchema,
  treatmentSummaryQuerySchema,
  updateTreatmentSchema,
} from './treatments.schema';

const treatmentIdParam = z.object({
  treatmentId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
});

export const createTreatmentRoute = createRoute({
  method: 'post',
  path: '/',
  tags: ['Treatments'],
  summary: 'Create a new treatment',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createTreatmentSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Treatment created successfully',
      content: {
        'application/json': {
          schema: treatmentResponseSchema,
        },
      },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    409: commonErrorResponses[409],
  },
  security: [{ cookieAuth: [] }],
});

export const getTreatmentsRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['Treatments'],
  summary: 'Get treatments for active organization',
  request: {
    query: paginationQuerySchema.extend(treatmentQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'Treatments retrieved successfully',
      content: {
        'application/json': {
          schema: treatmentListResponseSchema,
        },
      },
    },
    ...authErrorResponses,
  },
  security: [{ cookieAuth: [] }],
});

export const getTreatmentsSummaryRoute = createRoute({
  method: 'get',
  path: '/summary',
  tags: ['Treatments'],
  summary: 'Get treatments summary for selectors',
  request: {
    query: treatmentSummaryQuerySchema,
  },
  responses: {
    200: {
      description: 'Treatments summary retrieved successfully',
      content: {
        'application/json': {
          schema: treatmentsSummaryResponseSchema,
        },
      },
    },
    ...authErrorResponses,
  },
  security: [{ cookieAuth: [] }],
});

export const getTreatmentRoute = createRoute({
  method: 'get',
  path: '/{treatmentId}',
  tags: ['Treatments'],
  summary: 'Get a treatment by ID',
  request: {
    params: treatmentIdParam,
  },
  responses: {
    200: {
      description: 'Treatment retrieved successfully',
      content: {
        'application/json': {
          schema: treatmentResponseSchema,
        },
      },
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const updateTreatmentRoute = createRoute({
  method: 'patch',
  path: '/{treatmentId}',
  tags: ['Treatments'],
  summary: 'Update a treatment',
  request: {
    params: treatmentIdParam,
    body: {
      content: {
        'application/json': {
          schema: updateTreatmentSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Treatment updated successfully',
      content: {
        'application/json': {
          schema: treatmentResponseSchema,
        },
      },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
    409: commonErrorResponses[409],
  },
  security: [{ cookieAuth: [] }],
});
