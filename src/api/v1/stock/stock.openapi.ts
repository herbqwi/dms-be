import { createRoute, z } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import { createUuidParamSchema } from '../../../lib/schema-helpers';
import {
  addBranchStockSchema,
  branchStockResponseSchema,
  bulkRestockResponseSchema,
  bulkRestockSchema,
  categoriesResponseSchema,
  createStockItemSchema,
  stockItemListResponseSchema,
  stockItemQuerySchema,
  stockItemResponseSchema,
  updateBranchStockSchema,
  updateStockItemSchema,
  vendorsResponseSchema,
} from './stock.schema';

const tags = ['Stock'];

// Stock item routes
export const createStockItemRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a new stock item',
  description: 'Creates a new stock item in the active organization',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createStockItemSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Stock item created successfully',
      content: {
        'application/json': {
          schema: stockItemResponseSchema,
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

export const getStockItemsRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List stock items',
  description: 'Retrieves a paginated list of stock items in the active organization',
  request: {
    query: paginationQuerySchema.extend(stockItemQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of stock items',
      content: {
        'application/json': {
          schema: stockItemListResponseSchema,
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

export const getStockItemRoute = createRoute({
  method: 'get',
  path: '/{stockItemId}',
  tags,
  summary: 'Get stock item details',
  description: 'Retrieves full details of a specific stock item including branch quantities',
  request: {
    params: createUuidParamSchema('stockItemId'),
  },
  responses: {
    200: {
      description: 'Stock item details',
      content: {
        'application/json': {
          schema: stockItemResponseSchema,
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
      description: 'Stock item not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateStockItemRoute = createRoute({
  method: 'patch',
  path: '/{stockItemId}',
  tags,
  summary: 'Update stock item',
  description: 'Updates an existing stock item',
  request: {
    params: createUuidParamSchema('stockItemId'),
    body: {
      content: {
        'application/json': {
          schema: updateStockItemSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Stock item updated successfully',
      content: {
        'application/json': {
          schema: stockItemResponseSchema,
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
      description: 'Stock item not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteStockItemRoute = createRoute({
  method: 'delete',
  path: '/{stockItemId}',
  tags,
  summary: 'Delete stock item',
  description: 'Deletes a stock item (blocked if used in procedures)',
  request: {
    params: createUuidParamSchema('stockItemId'),
  },
  responses: {
    204: {
      description: 'Stock item deleted successfully',
    },
    400: {
      description: 'Cannot delete stock item that is used in procedures',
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
      description: 'Stock item not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

// Branch stock routes
export const getBranchStocksRoute = createRoute({
  method: 'get',
  path: '/{stockItemId}/branches',
  tags,
  summary: 'Get stock quantities per branch',
  description: 'Retrieves stock quantities and status for each branch',
  request: {
    params: createUuidParamSchema('stockItemId'),
  },
  responses: {
    200: {
      description: 'Branch stock list',
      content: {
        'application/json': {
          schema: z.object({ data: z.array(branchStockResponseSchema) }),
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
      description: 'Stock item not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const addBranchStockRoute = createRoute({
  method: 'post',
  path: '/{stockItemId}/branches',
  tags,
  summary: 'Add stock to a branch',
  description: 'Adds stock tracking for a new branch',
  request: {
    params: createUuidParamSchema('stockItemId'),
    body: {
      content: {
        'application/json': {
          schema: addBranchStockSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Branch stock added successfully',
      content: {
        'application/json': {
          schema: branchStockResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request - stock already exists for this branch',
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
      description: 'Stock item not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateBranchStockRoute = createRoute({
  method: 'patch',
  path: '/{stockItemId}/branches/{branchId}',
  tags,
  summary: 'Update branch stock',
  description: 'Updates quantity and/or status for a specific branch',
  request: {
    params: z.object({
      stockItemId: z.string().uuid(),
      branchId: z.string().uuid(),
    }),
    body: {
      content: {
        'application/json': {
          schema: updateBranchStockSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Branch stock updated successfully',
      content: {
        'application/json': {
          schema: branchStockResponseSchema,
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
      description: 'Branch stock not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

// Bulk restock route
export const bulkRestockRoute = createRoute({
  method: 'post',
  path: '/bulk-restock',
  tags,
  summary: 'Bulk restock items',
  description: 'Adds stock quantities for multiple items in a single branch (creates or increments)',
  request: {
    body: {
      content: {
        'application/json': {
          schema: bulkRestockSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Bulk restock completed successfully',
      content: {
        'application/json': {
          schema: bulkRestockResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request - validation error or stock items not found',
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

// Autocomplete routes
export const getCategoriesRoute = createRoute({
  method: 'get',
  path: '/categories',
  tags,
  summary: 'Get unique categories',
  description: 'Retrieves unique category values for autocomplete',
  responses: {
    200: {
      description: 'List of categories',
      content: {
        'application/json': {
          schema: categoriesResponseSchema,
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

export const getVendorsRoute = createRoute({
  method: 'get',
  path: '/vendors',
  tags,
  summary: 'Get unique vendors',
  description: 'Retrieves unique vendor values for autocomplete',
  responses: {
    200: {
      description: 'List of vendors',
      content: {
        'application/json': {
          schema: vendorsResponseSchema,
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
