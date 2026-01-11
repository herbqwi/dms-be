import { createRoute } from '@hono/zod-openapi';

import { authErrorResponses, crudErrorResponses } from '../../../lib/error-schema';
import {
  acceptOwnershipTransferBodySchema,
  acceptOwnershipTransferResponseSchema,
  cancelAccountDeletionResponseSchema,
  initiateAccountDeletionBodySchema,
  initiateAccountDeletionResponseSchema,
  ownedClinicsResponseSchema,
  pendingDeletionStatusResponseSchema,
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

export const getPendingDeletionStatusRoute = createRoute({
  method: 'get',
  path: '/status',
  tags: ['Account Deletion'],
  summary: 'Get pending deletion status',
  description: 'Get the current pending account deletion status',
  responses: {
    200: {
      description: 'Pending deletion status retrieved successfully',
      content: {
        'application/json': {
          schema: pendingDeletionStatusResponseSchema,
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
  summary: 'Initiate account deletion',
  description: 'Start account deletion with optional ownership transfer',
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
      description: 'Account deletion initiated successfully',
      content: {
        'application/json': {
          schema: initiateAccountDeletionResponseSchema,
        },
      },
    },
    ...crudErrorResponses,
  },
});

export const cancelAccountDeletionRoute = createRoute({
  method: 'post',
  path: '/cancel',
  tags: ['Account Deletion'],
  summary: 'Cancel pending account deletion',
  description: 'Cancel a pending account deletion request',
  responses: {
    200: {
      description: 'Account deletion cancelled successfully',
      content: {
        'application/json': {
          schema: cancelAccountDeletionResponseSchema,
        },
      },
    },
    ...crudErrorResponses,
  },
});

export const acceptOwnershipTransferRoute = createRoute({
  method: 'post',
  path: '/accept-ownership-transfer',
  tags: ['Account Deletion'],
  summary: 'Accept ownership transfer invitation',
  description: 'Accept an owner invitation and trigger account deletion of previous owner',
  request: {
    body: {
      content: {
        'application/json': {
          schema: acceptOwnershipTransferBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Ownership transferred successfully',
      content: {
        'application/json': {
          schema: acceptOwnershipTransferResponseSchema,
        },
      },
    },
    ...crudErrorResponses,
  },
});
