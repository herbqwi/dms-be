import { createRoute, z } from '@hono/zod-openapi';

import { authErrorResponses, commonErrorResponses } from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import {
  branchListResponseSchema,
  branchQuerySchema,
  branchResponseSchema,
  createBranchSchema,
  updateBranchSchema,
} from './branches.schema';

const branchIdParam = z.object({
  branchId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
});

export const createBranchRoute = createRoute({
  method: 'post',
  path: '/',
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
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    409: commonErrorResponses[409],
  },
});

export const getBranchesRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['Branches'],
  summary: 'Get all branches for active clinic',
  request: {
    query: paginationQuerySchema.extend(branchQuerySchema.shape),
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
    ...authErrorResponses,
  },
});

export const getBranchRoute = createRoute({
  method: 'get',
  path: '/{branchId}',
  tags: ['Branches'],
  summary: 'Get a branch by ID',
  request: {
    params: branchIdParam,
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
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
});

export const updateBranchRoute = createRoute({
  method: 'patch',
  path: '/{branchId}',
  tags: ['Branches'],
  summary: 'Update a branch',
  request: {
    params: branchIdParam,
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
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
    409: commonErrorResponses[409],
  },
});

export const deleteBranchRoute = createRoute({
  method: 'delete',
  path: '/{branchId}',
  tags: ['Branches'],
  summary: 'Archive a branch',
  description:
    'Archives a branch, hard-deletes only future treatment plans in that branch, and keeps historical treatment plans as read-only records',
  request: {
    params: branchIdParam,
  },
  responses: {
    204: {
      description: 'Branch archived successfully',
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
});
