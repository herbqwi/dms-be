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
  assignProcedureStockSchema,
  createProcedureSchema,
  createTreatmentPlanSchema,
  procedureResponseSchema,
  procedureStockItemsResponseSchema,
  treatmentPlanListResponseSchema,
  treatmentPlanQuerySchema,
  treatmentPlanResponseSchema,
  updateProcedureSchema,
  updateTreatmentPlanSchema,
} from './treatment-plans.schema';

const tags = ['Treatment Plans'];

export const createTreatmentPlanRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a new treatment plan',
  description: 'Creates a new treatment plan for a patient with optional procedures',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createTreatmentPlanSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Treatment plan created successfully',
      content: {
        'application/json': {
          schema: treatmentPlanResponseSchema,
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
  },
  security: [{ cookieAuth: [] }],
});

export const getTreatmentPlansRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List treatment plans',
  description: 'Retrieves a paginated list of treatment plans with optional filters. Use include=procedures to include procedures for each treatment plan.',
  request: {
    query: paginationQuerySchema.extend(treatmentPlanQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of treatment plans',
      content: {
        'application/json': {
          schema: treatmentPlanListResponseSchema,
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

export const getTreatmentPlanRoute = createRoute({
  method: 'get',
  path: '/{treatmentPlanId}',
  tags,
  summary: 'Get treatment plan details',
  description: 'Retrieves full details of a specific treatment plan including procedures',
  request: {
    params: createUuidParamSchema('treatmentPlanId'),
  },
  responses: {
    200: {
      description: 'Treatment plan details',
      content: {
        'application/json': {
          schema: treatmentPlanResponseSchema,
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
      description: 'Treatment plan not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateTreatmentPlanRoute = createRoute({
  method: 'patch',
  path: '/{treatmentPlanId}',
  tags,
  summary: 'Update treatment plan',
  description: 'Updates an existing treatment plan',
  request: {
    params: createUuidParamSchema('treatmentPlanId'),
    body: {
      content: {
        'application/json': {
          schema: updateTreatmentPlanSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Treatment plan updated successfully',
      content: {
        'application/json': {
          schema: treatmentPlanResponseSchema,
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
      description: 'Treatment plan not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteTreatmentPlanRoute = createRoute({
  method: 'delete',
  path: '/{treatmentPlanId}',
  tags,
  summary: 'Delete treatment plan',
  description: 'Deletes a treatment plan and all its procedures',
  request: {
    params: createUuidParamSchema('treatmentPlanId'),
  },
  responses: {
    204: {
      description: 'Treatment plan deleted successfully',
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
      description: 'Treatment plan not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const addProcedureRoute = createRoute({
  method: 'post',
  path: '/{treatmentPlanId}/procedures',
  tags,
  summary: 'Add procedure to treatment plan',
  description: 'Adds a new procedure step to a treatment plan',
  request: {
    params: createUuidParamSchema('treatmentPlanId'),
    body: {
      content: {
        'application/json': {
          schema: createProcedureSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Procedure added successfully',
      content: {
        'application/json': {
          schema: procedureResponseSchema,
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
    404: {
      description: 'Treatment plan not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateProcedureRoute = createRoute({
  method: 'patch',
  path: '/{treatmentPlanId}/procedures/{procedureId}',
  tags,
  summary: 'Update procedure',
  description: 'Updates an existing procedure',
  request: {
    params: createUuidParamSchema('treatmentPlanId').extend(
      createUuidParamSchema('procedureId').shape
    ),
    body: {
      content: {
        'application/json': {
          schema: updateProcedureSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Procedure updated successfully',
      content: {
        'application/json': {
          schema: procedureResponseSchema,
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
    404: {
      description: 'Procedure not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteProcedureRoute = createRoute({
  method: 'delete',
  path: '/{treatmentPlanId}/procedures/{procedureId}',
  tags,
  summary: 'Delete procedure',
  description: 'Deletes a procedure from a treatment plan',
  request: {
    params: createUuidParamSchema('treatmentPlanId').extend(
      createUuidParamSchema('procedureId').shape
    ),
  },
  responses: {
    204: {
      description: 'Procedure deleted successfully',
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
      description: 'Procedure not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

// Procedure stock item routes
export const getProcedureStockItemsRoute = createRoute({
  method: 'get',
  path: '/{treatmentPlanId}/procedures/{procedureId}/stock-items',
  tags,
  summary: 'Get procedure stock items',
  description: 'Retrieves stock items assigned to a procedure',
  request: {
    params: createUuidParamSchema('treatmentPlanId').extend(
      createUuidParamSchema('procedureId').shape
    ),
  },
  responses: {
    200: {
      description: 'List of stock items assigned to procedure',
      content: {
        'application/json': {
          schema: procedureStockItemsResponseSchema,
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
      description: 'Procedure not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const assignProcedureStockItemsRoute = createRoute({
  method: 'post',
  path: '/{treatmentPlanId}/procedures/{procedureId}/stock-items',
  tags,
  summary: 'Assign stock items to procedure',
  description: 'Assigns stock items to a procedure and immediately deducts from inventory',
  request: {
    params: createUuidParamSchema('treatmentPlanId').extend(
      createUuidParamSchema('procedureId').shape
    ),
    body: {
      content: {
        'application/json': {
          schema: assignProcedureStockSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Stock items assigned successfully',
      content: {
        'application/json': {
          schema: procedureStockItemsResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request - insufficient stock or validation error',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    404: {
      description: 'Procedure or stock item not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const removeProcedureStockItemRoute = createRoute({
  method: 'delete',
  path: '/{treatmentPlanId}/procedures/{procedureId}/stock-items/{stockItemId}',
  tags,
  summary: 'Remove stock item from procedure',
  description: 'Removes a stock item from a procedure and restores quantity to inventory',
  request: {
    params: createUuidParamSchema('treatmentPlanId')
      .extend(createUuidParamSchema('procedureId').shape)
      .extend(createUuidParamSchema('stockItemId').shape),
  },
  responses: {
    204: {
      description: 'Stock item removed successfully',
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
      description: 'Stock item assignment not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
