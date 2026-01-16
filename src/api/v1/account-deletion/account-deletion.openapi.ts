import { createRoute } from '@hono/zod-openapi';

import { authErrorResponses, crudErrorResponses } from '../../../lib/error-schema';
import {
  eligibleOwnersResponseSchema,
  initiateAccountDeletionBodySchema,
  initiateAccountDeletionResponseSchema,
  ownedClinicsResponseSchema,
} from './account-deletion.schema';

export const getOwnedClinicsRoute = createRoute({
  method: 'get',
  path: '/owned-clinics',
  tags: ['Account Deletion'],
  summary: 'Get owned clinics',
  description: 'Get list of all clinics the user owns',
  responses: {
    200: {
      description: 'Owned clinics retrieved successfully',
      content: {
        'application/json': {
          schema: ownedClinicsResponseSchema,
        },
      },
    },
    ...authErrorResponses,
  },
});

export const getEligibleOwnersRoute = createRoute({
  method: 'get',
  path: '/eligible-owners',
  tags: ['Account Deletion'],
  summary: 'Get eligible owners for ownership transfer',
  description: 'Get list of all staff members who can become the new owner of owned clinics',
  responses: {
    200: {
      description: 'Eligible owners retrieved successfully',
      content: {
        'application/json': {
          schema: eligibleOwnersResponseSchema,
        },
      },
    },
    ...authErrorResponses,
  },
});

export const initiateAccountDeletionRoute = createRoute({
  method: 'post',
  path: '/initiate',
  tags: ['Account Deletion'],
  summary: 'Delete account',
  description:
    'Delete the user account. If the user owns clinics, optionally transfer ownership to another user or delete all owned clinics.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: initiateAccountDeletionBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Account deleted successfully',
      content: {
        'application/json': {
          schema: initiateAccountDeletionResponseSchema,
        },
      },
    },
    ...crudErrorResponses,
  },
});
