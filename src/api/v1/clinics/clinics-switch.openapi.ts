import { createRoute } from '@hono/zod-openapi';

import { errorResponseSchema } from '../../../lib/error-schema';
import { clinicResponseSchema } from './clinics.schema';
import { switchClinicSchema } from './clinics-switch.schema';

export const switchClinicRoute = createRoute({
  method: 'post',
  path: '/switch',
  tags: ['Clinics'],
  summary: 'Switch active clinic',
  description:
    'Set the active clinic for the current session. User must have access to this clinic.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: switchClinicSchema,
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
      description: 'Clinic switched successfully',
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
      description: 'Forbidden - User does not have access to this clinic',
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

export const getActiveClinicRoute = createRoute({
  method: 'get',
  path: '/active',
  tags: ['Clinics'],
  summary: 'Get active clinic',
  description: 'Get the currently active clinic for the session',
  responses: {
    200: {
      content: {
        'application/json': {
          schema: clinicResponseSchema,
        },
      },
      description: 'Active clinic retrieved successfully',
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
      description: 'No active clinic set',
    },
  },
});
