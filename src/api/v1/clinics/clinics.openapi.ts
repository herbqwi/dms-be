import { createRoute, z } from '@hono/zod-openapi';

import { errorResponseSchema } from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import {
  clinicListResponseSchema,
  clinicResponseSchema,
  createClinicSchema,
  updateClinicSchema,
} from './clinics.schema';

const clinicIdParam = z.object({
  id: z.uuid().openapi({
    param: {
      name: 'id',
      in: 'path',
    },
    example: '550e8400-e29b-41d4-a716-446655440000',
  }),
});

export const createClinicRoute = createRoute({
  method: 'post',
  path: '/',
  tags: ['Clinics'],
  summary: 'Create a new clinic',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createClinicSchema,
        },
      },
    },
  },
  responses: {
    201: {
      content: {
        'application/json': {
          schema: clinicResponseSchema,
        },
      },
      description: 'Clinic created successfully',
    },
    400: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Invalid input',
    },
    401: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Unauthorized',
    },
    409: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Clinic with this name already exists',
    },
  },
});

export const getClinicsRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['Clinics'],
  summary: 'Get all clinics for the current user',
  request: {
    query: paginationQuerySchema,
  },
  responses: {
    200: {
      content: {
        'application/json': {
          schema: clinicListResponseSchema,
        },
      },
      description: 'Clinics retrieved successfully',
    },
    401: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Unauthorized',
    },
  },
});

export const getClinicRoute = createRoute({
  method: 'get',
  path: '/{id}',
  tags: ['Clinics'],
  summary: 'Get a specific clinic by ID',
  request: {
    params: clinicIdParam,
  },
  responses: {
    200: {
      content: {
        'application/json': {
          schema: clinicResponseSchema,
        },
      },
      description: 'Clinic retrieved successfully',
    },
    401: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Unauthorized',
    },
    404: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Clinic not found',
    },
  },
});

export const updateClinicRoute = createRoute({
  method: 'put',
  path: '/{id}',
  tags: ['Clinics'],
  summary: 'Update a clinic',
  request: {
    params: clinicIdParam,
    body: {
      content: {
        'application/json': {
          schema: updateClinicSchema,
        },
      },
    },
  },
  responses: {
    200: {
      content: {
        'application/json': {
          schema: clinicResponseSchema,
        },
      },
      description: 'Clinic updated successfully',
    },
    401: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Unauthorized',
    },
    403: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Forbidden - Only owner can update',
    },
    404: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Clinic not found',
    },
    409: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Clinic with this name already exists',
    },
  },
});

export const deleteClinicRoute = createRoute({
  method: 'delete',
  path: '/{id}',
  tags: ['Clinics'],
  summary: 'Delete a clinic',
  request: {
    params: clinicIdParam,
  },
  responses: {
    204: {
      description: 'Clinic deleted successfully',
    },
    401: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Unauthorized',
    },
    403: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Forbidden - Only owner can delete',
    },
    404: {
      content: {
        'application/json': {
          schema: errorResponseSchema,
        },
      },
      description: 'Clinic not found',
    },
  },
});
