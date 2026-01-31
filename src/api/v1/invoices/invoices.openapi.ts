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
  cancelInvoiceResponseSchema,
  createInvoiceSchema,
  createPaymentSchema,
  invoiceListResponseSchema,
  invoiceQuerySchema,
  invoiceResponseSchema,
  paymentResponseSchema,
  updateInvoiceSchema,
} from './invoices.schema';

const tags = ['Invoices'];

export const createInvoiceRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a new invoice',
  description: 'Creates a new invoice for a patient, optionally linked to a treatment plan',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createInvoiceSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Invoice created successfully',
      content: {
        'application/json': {
          schema: invoiceResponseSchema,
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

export const getInvoicesRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List invoices',
  description: 'Retrieves a paginated list of invoices with optional filters. Use include=payments to include payments for each invoice.',
  request: {
    query: paginationQuerySchema.extend(invoiceQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of invoices',
      content: {
        'application/json': {
          schema: invoiceListResponseSchema,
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

export const getInvoiceRoute = createRoute({
  method: 'get',
  path: '/{invoiceId}',
  tags,
  summary: 'Get invoice details',
  description: 'Retrieves full details of a specific invoice including payments',
  request: {
    params: createUuidParamSchema('invoiceId'),
  },
  responses: {
    200: {
      description: 'Invoice details',
      content: {
        'application/json': {
          schema: invoiceResponseSchema,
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
      description: 'Invoice not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateInvoiceRoute = createRoute({
  method: 'patch',
  path: '/{invoiceId}',
  tags,
  summary: 'Update invoice',
  description: 'Updates an existing invoice',
  request: {
    params: createUuidParamSchema('invoiceId'),
    body: {
      content: {
        'application/json': {
          schema: updateInvoiceSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Invoice updated successfully',
      content: {
        'application/json': {
          schema: invoiceResponseSchema,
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
      description: 'Invoice not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const issueInvoiceRoute = createRoute({
  method: 'post',
  path: '/{invoiceId}/issue',
  tags,
  summary: 'Issue invoice',
  description: 'Issues a draft invoice, setting it to issued status with timestamp',
  request: {
    params: createUuidParamSchema('invoiceId'),
  },
  responses: {
    200: {
      description: 'Invoice issued successfully',
      content: {
        'application/json': {
          schema: invoiceResponseSchema,
        },
      },
    },
    400: {
      description: 'Invoice already issued or cancelled',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    404: {
      description: 'Invoice not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const cancelInvoiceRoute = createRoute({
  method: 'post',
  path: '/{invoiceId}/cancel',
  tags,
  summary: 'Cancel invoice',
  description: 'Cancels an invoice and refunds any payments. Returns the refunded amount.',
  request: {
    params: createUuidParamSchema('invoiceId'),
  },
  responses: {
    200: {
      description: 'Invoice cancelled successfully with refund information',
      content: {
        'application/json': {
          schema: cancelInvoiceResponseSchema,
        },
      },
    },
    400: {
      description: 'Invoice is already cancelled',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    404: {
      description: 'Invoice not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const addPaymentRoute = createRoute({
  method: 'post',
  path: '/{invoiceId}/payments',
  tags,
  summary: 'Add payment to invoice',
  description: 'Records a payment against an invoice',
  request: {
    params: createUuidParamSchema('invoiceId'),
    body: {
      content: {
        'application/json': {
          schema: createPaymentSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Payment recorded successfully',
      content: {
        'application/json': {
          schema: paymentResponseSchema,
        },
      },
    },
    400: {
      description: 'Payment exceeds invoice balance or invoice is cancelled',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    404: {
      description: 'Invoice not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteInvoiceRoute = createRoute({
  method: 'delete',
  path: '/{invoiceId}',
  tags,
  summary: 'Delete invoice',
  description: 'Deletes an invoice. Only invoices with no payments can be deleted.',
  request: {
    params: createUuidParamSchema('invoiceId'),
  },
  responses: {
    204: {
      description: 'Invoice deleted successfully',
    },
    400: {
      description: 'Invoice has payments and cannot be deleted',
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
      description: 'Invoice not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deletePaymentRoute = createRoute({
  method: 'delete',
  path: '/{invoiceId}/payments/{paymentId}',
  tags,
  summary: 'Delete payment',
  description: 'Removes a payment from an invoice',
  request: {
    params: createUuidParamSchema('invoiceId').extend(createUuidParamSchema('paymentId').shape),
  },
  responses: {
    204: {
      description: 'Payment deleted successfully',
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
      description: 'Payment not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
