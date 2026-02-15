import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  conflictErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import {
  confirmTransferBodySchema,
  confirmTransferResponseSchema,
  conversionIdParamSchema,
  createCurrencyConversionBodySchema,
  currencyConversionBatchResponseSchema,
  deleteMemberParamsSchema,
  deleteMemberResponseSchema,
  eligibleOwnersResponseSchema,
  inviteByCodeBodySchema,
  inviteByCodeResponseSchema,
  organizationListResponseSchema,
  requestTransferOtpBodySchema,
  requestTransferOtpResponseSchema,
  staffPaginatedResponseSchema,
  staffQuerySchema,
} from './organizations.schema';

const tags = ['Organizations'];

export const getOrganizationsRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List user organizations with owner',
  description:
    'Retrieves a list of organizations the user is a member of, including owner information',
  responses: {
    200: {
      description: 'List of organizations with owner info',
      content: {
        'application/json': {
          schema: organizationListResponseSchema,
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

export const getOrganizationStaffRoute = createRoute({
  method: 'get',
  path: '/staff',
  tags,
  summary: 'Get organization staff (members and invitations)',
  description: 'Retrieves paginated members and pending invitations for the active organization',
  request: {
    query: staffQuerySchema,
  },
  responses: {
    200: {
      description: 'Staff data including paginated members and pending invitations',
      content: {
        'application/json': {
          schema: staffPaginatedResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request (no active organization)',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteMemberRoute = createRoute({
  method: 'delete',
  path: '/{organizationId}/members/{memberId}',
  tags,
  summary: 'Remove a member from an organization',
  description: 'Removes a member from the specified organization. Requires owner or admin role.',
  request: {
    params: deleteMemberParamsSchema,
  },
  responses: {
    200: {
      description: 'Member removed successfully',
      content: {
        'application/json': {
          schema: deleteMemberResponseSchema,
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
      description: 'Forbidden (insufficient permissions or cannot remove owner)',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'Member not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getEligibleOwnersRoute = createRoute({
  method: 'get',
  path: '/transfer-ownership/eligible-owners',
  tags,
  summary: 'Get eligible owners for transfer',
  description: 'Retrieves members who can receive ownership of the active organization',
  responses: {
    200: {
      description: 'List of eligible owners',
      content: {
        'application/json': {
          schema: eligibleOwnersResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request (no active organization)',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden (not the owner)',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const requestTransferOtpRoute = createRoute({
  method: 'post',
  path: '/transfer-ownership/request-otp',
  tags,
  summary: 'Request OTP for ownership transfer',
  description: 'Sends an OTP to verify ownership transfer. Requires password verification.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: requestTransferOtpBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'OTP sent successfully',
      content: {
        'application/json': {
          schema: requestTransferOtpResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized or invalid password',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden (not the owner)',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    404: {
      description: 'New owner not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const confirmTransferRoute = createRoute({
  method: 'post',
  path: '/transfer-ownership/confirm',
  tags,
  summary: 'Confirm ownership transfer with OTP',
  description: 'Verifies OTP and transfers organization ownership',
  request: {
    body: {
      content: {
        'application/json': {
          schema: confirmTransferBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Ownership transferred successfully',
      content: {
        'application/json': {
          schema: confirmTransferResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request (invalid or expired OTP)',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden (not the owner)',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const inviteByCodeRoute = createRoute({
  method: 'post',
  path: '/invite-by-code',
  tags,
  summary: 'Invite a member by invitation code',
  description: 'Looks up a user by their invitation code and creates an invitation for them',
  request: {
    body: {
      content: {
        'application/json': {
          schema: inviteByCodeBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Invitation created',
      content: {
        'application/json': {
          schema: inviteByCodeResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request (cannot invite yourself)',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    404: {
      description: 'User not found with the provided invitation code',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
    409: {
      description: 'User is already a member or has a pending invitation',
      content: { 'application/json': { schema: conflictErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const createCurrencyConversionRoute = createRoute({
  method: 'post',
  path: '/currency-conversions',
  tags,
  summary: 'Create a currency conversion job',
  description:
    'Starts an async currency conversion for the active organization. Owner-only. All monetary values will be multiplied by the provided rate.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createCurrencyConversionBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: 'Conversion job created',
      content: {
        'application/json': {
          schema: currencyConversionBatchResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request (invalid rate, unsupported pair, or already set)',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    403: {
      description: 'Forbidden (not the owner)',
      content: { 'application/json': { schema: forbiddenErrorSchema } },
    },
    409: {
      description: 'Conflict (conversion already in progress)',
      content: { 'application/json': { schema: conflictErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getCurrencyConversionRoute = createRoute({
  method: 'get',
  path: '/currency-conversions/{conversionId}',
  tags,
  summary: 'Get currency conversion status',
  description: 'Retrieves the status of a specific currency conversion job',
  request: {
    params: conversionIdParamSchema,
  },
  responses: {
    200: {
      description: 'Conversion job details',
      content: {
        'application/json': {
          schema: currencyConversionBatchResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
    404: {
      description: 'Conversion not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
