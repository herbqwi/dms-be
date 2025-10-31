import { createRoute, z } from '@hono/zod-openapi';

import { errorResponseSchema } from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import {
  branchListResponseSchema,
  branchResponseSchema,
  createBranchSchema,
  updateBranchSchema,
} from './branches.schema';

export const createBranchRoute = createRoute({
  method: 'post',
  path: '/v1/branches',
  tags: ['Branches'],
  summary: 'Create a new branch',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createBranchSchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Branch created successfully',
      content: {
        'application/json': {
          schema: branchResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    409: {
      description: 'Conflict',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
  },
});

export const getBranchesRoute = createRoute({
  method: 'get',
  path: '/v1/branches',
  tags: ['Branches'],
  summary: 'Get all branches for active clinic',
  request: {
    query: paginationQuerySchema,
  },
  responses: {
    200: {
      description: 'Branches retrieved successfully',
      content: {
        'application/json': {
          schema: branchListResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
  },
});

export const getBranchRoute = createRoute({
  method: 'get',
  path: '/v1/branches/{branchId}',
  tags: ['Branches'],
  summary: 'Get a branch by ID',
  request: {
    params: z.object({
      branchId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
    }),
  },
  responses: {
    200: {
      description: 'Branch retrieved successfully',
      content: {
        'application/json': {
          schema: branchResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    404: {
      description: 'Not found',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
  },
});

export const updateBranchRoute = createRoute({
  method: 'patch',
  path: '/v1/branches/{branchId}',
  tags: ['Branches'],
  summary: 'Update a branch',
  request: {
    params: z.object({
      branchId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
    }),
    body: {
      content: {
        'application/json': {
          schema: updateBranchSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Branch updated successfully',
      content: {
        'application/json': {
          schema: branchResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    404: {
      description: 'Not found',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    409: {
      description: 'Conflict',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
  },
});

export const deleteBranchRoute = createRoute({
  method: 'delete',
  path: '/v1/branches/{branchId}',
  tags: ['Branches'],
  summary: 'Delete a branch',
  request: {
    params: z.object({
      branchId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
    }),
  },
  responses: {
    204: {
      description: 'Branch deleted successfully',
    },
    401: {
      description: 'Unauthorized',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    403: {
      description: 'Forbidden',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
    404: {
      description: 'Not found',
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
    },
  },
});
