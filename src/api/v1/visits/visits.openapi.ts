import { createRoute, z } from '@hono/zod-openapi';

import { authErrorResponses, commonErrorResponses } from '../../../lib/error-schema';
import {
  addToothTreatmentSchema,
  addVisitStockItemSchema,
  batchSyncResponseSchema,
  batchSyncSchema,
  createVisitSchema,
  syncVisitInvoicesResponseSchema,
  syncVisitInvoicesSchema,
  toothHistoryResponseSchema,
  toothTreatmentResponseSchema,
  updateToothTreatmentSchema,
  updateVisitSchema,
  updateVisitStockItemSchema,
  visitByDateQuerySchema,
  visitByDateRangeQuerySchema,
  visitListResponseSchema,
  visitPaginatedListResponseSchema,
  visitQuerySchema,
  visitResponseSchema,
  visitStockItemResponseSchema,
} from './visits.schema';

const visitIdParam = z.object({
  visitId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
});

const visitAndTreatmentParams = z.object({
  visitId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
  toothTreatmentId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174001' }),
});

const visitAndStockItemParams = z.object({
  visitId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
  visitStockItemId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174003' }),
});

const patientIdParam = z.object({
  patientId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174002' }),
});

export const createVisitRoute = createRoute({
  method: 'post',
  path: '/',
  tags: ['Visits'],
  summary: 'Create a new visit',
  request: {
    body: {
      content: { 'application/json': { schema: createVisitSchema } },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Visit created successfully',
      content: { 'application/json': { schema: visitResponseSchema } },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
  },
  security: [{ cookieAuth: [] }],
});

export const getVisitsRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['Visits'],
  summary: 'List visits with filters',
  description:
    'Canonical visit list endpoint. Supports patient, dentist, date, date-range, status, and pagination filters.',
  request: {
    query: visitQuerySchema,
  },
  responses: {
    200: {
      description: 'Visits retrieved successfully',
      content: { 'application/json': { schema: visitPaginatedListResponseSchema } },
    },
    ...authErrorResponses,
  },
  security: [{ cookieAuth: [] }],
});

export const getVisitRoute = createRoute({
  method: 'get',
  path: '/{visitId}',
  tags: ['Visits'],
  summary: 'Get a visit by ID',
  request: {
    params: visitIdParam,
  },
  responses: {
    200: {
      description: 'Visit retrieved successfully',
      content: { 'application/json': { schema: visitResponseSchema } },
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const updateVisitRoute = createRoute({
  method: 'patch',
  path: '/{visitId}',
  tags: ['Visits'],
  summary: 'Update a visit',
  request: {
    params: visitIdParam,
    body: {
      content: { 'application/json': { schema: updateVisitSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Visit updated successfully',
      content: { 'application/json': { schema: visitResponseSchema } },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const deleteVisitRoute = createRoute({
  method: 'delete',
  path: '/{visitId}',
  tags: ['Visits'],
  summary: 'Delete a visit',
  request: {
    params: visitIdParam,
  },
  responses: {
    200: {
      description: 'Visit deleted successfully',
      content: { 'application/json': { schema: z.object({ success: z.literal(true) }) } },
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const addToothTreatmentRoute = createRoute({
  method: 'post',
  path: '/{visitId}/tooth-treatments',
  tags: ['Visits'],
  summary: 'Add a tooth treatment to a visit',
  request: {
    params: visitIdParam,
    body: {
      content: { 'application/json': { schema: addToothTreatmentSchema } },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Tooth treatment added successfully',
      content: { 'application/json': { schema: toothTreatmentResponseSchema } },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const updateToothTreatmentRoute = createRoute({
  method: 'patch',
  path: '/{visitId}/tooth-treatments/{toothTreatmentId}',
  tags: ['Visits'],
  summary: 'Update a tooth treatment price',
  request: {
    params: visitAndTreatmentParams,
    body: {
      content: { 'application/json': { schema: updateToothTreatmentSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Tooth treatment updated successfully',
      content: { 'application/json': { schema: toothTreatmentResponseSchema } },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const removeToothTreatmentRoute = createRoute({
  method: 'delete',
  path: '/{visitId}/tooth-treatments/{toothTreatmentId}',
  tags: ['Visits'],
  summary: 'Remove a tooth treatment from a visit',
  request: {
    params: visitAndTreatmentParams,
  },
  responses: {
    200: {
      description: 'Tooth treatment removed successfully',
      content: { 'application/json': { schema: z.object({ success: z.literal(true) }) } },
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const getVisitsByDateRangeRoute = createRoute({
  method: 'get',
  path: '/by-date-range',
  tags: ['Visits'],
  summary: 'Get visits within a date range',
  request: {
    query: visitByDateRangeQuerySchema,
  },
  responses: {
    200: {
      description: 'Visits retrieved successfully',
      content: { 'application/json': { schema: visitListResponseSchema } },
    },
    ...authErrorResponses,
  },
  security: [{ cookieAuth: [] }],
});

export const getVisitsByDateRoute = createRoute({
  method: 'get',
  path: '/by-date',
  tags: ['Visits'],
  summary: 'Get visits for a specific date',
  request: {
    query: visitByDateQuerySchema,
  },
  responses: {
    200: {
      description: 'Visits retrieved successfully',
      content: { 'application/json': { schema: visitListResponseSchema } },
    },
    ...authErrorResponses,
  },
  security: [{ cookieAuth: [] }],
});

export const syncVisitInvoicesRoute = createRoute({
  method: 'post',
  path: '/sync-invoices',
  tags: ['Visits'],
  summary: 'Sync invoices for all visits of a patient',
  request: {
    body: {
      content: { 'application/json': { schema: syncVisitInvoicesSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Invoices synced successfully',
      content: { 'application/json': { schema: syncVisitInvoicesResponseSchema } },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
  },
  security: [{ cookieAuth: [] }],
});

export const getToothHistoryRoute = createRoute({
  method: 'get',
  path: '/patient/{patientId}/tooth-history',
  tags: ['Visits'],
  summary: 'Get tooth treatment history for a patient',
  request: {
    params: patientIdParam,
  },
  responses: {
    200: {
      description: 'Tooth history retrieved successfully',
      content: { 'application/json': { schema: toothHistoryResponseSchema } },
    },
    ...authErrorResponses,
  },
  security: [{ cookieAuth: [] }],
});

export const addVisitStockItemRoute = createRoute({
  method: 'post',
  path: '/{visitId}/stock-items',
  tags: ['Visits'],
  summary: 'Add a stock item to a visit',
  request: {
    params: visitIdParam,
    body: {
      content: { 'application/json': { schema: addVisitStockItemSchema } },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Stock item added successfully',
      content: { 'application/json': { schema: visitStockItemResponseSchema } },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const updateVisitStockItemRoute = createRoute({
  method: 'patch',
  path: '/{visitId}/stock-items/{visitStockItemId}',
  tags: ['Visits'],
  summary: 'Update a stock item quantity',
  request: {
    params: visitAndStockItemParams,
    body: {
      content: { 'application/json': { schema: updateVisitStockItemSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Stock item updated successfully',
      content: { 'application/json': { schema: visitStockItemResponseSchema } },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const removeVisitStockItemRoute = createRoute({
  method: 'delete',
  path: '/{visitId}/stock-items/{visitStockItemId}',
  tags: ['Visits'],
  summary: 'Remove a stock item from a visit',
  request: {
    params: visitAndStockItemParams,
  },
  responses: {
    200: {
      description: 'Stock item removed successfully',
      content: { 'application/json': { schema: z.object({ success: z.literal(true) }) } },
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const batchSyncRoute = createRoute({
  method: 'post',
  path: '/batch-sync',
  tags: ['Visits'],
  summary: 'Batch sync visits, treatments, and stock items',
  request: {
    body: {
      content: { 'application/json': { schema: batchSyncSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Batch sync completed successfully',
      content: { 'application/json': { schema: batchSyncResponseSchema } },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
  },
  security: [{ cookieAuth: [] }],
});
