import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import {
  deleteMemberParamsSchema,
  deleteMemberResponseSchema,
  organizationListResponseSchema,
  staffQuerySchema,
  staffResponseSchema,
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
  description: 'Retrieves all members and pending invitations for the active organization',
  request: {
    query: staffQuerySchema,
  },
  responses: {
    200: {
      description: 'Staff data including members and pending invitations',
      content: {
        'application/json': {
          schema: staffResponseSchema,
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
