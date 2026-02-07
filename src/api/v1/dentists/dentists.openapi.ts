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
  createDentistSchema,
  dentistListResponseSchema,
  dentistQuerySchema,
  dentistResponseSchema,
  dentistScheduleResponseSchema,
  dentistSummaryListResponseSchema,
  eligibleMembersResponseSchema,
  promoteMemberSchema,
  scheduleQuerySchema,
  updateDentistSchema,
} from './dentists.schema';

const tags = ['Dentists'];

export const createDentistRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a new dentist profile',
  description: 'Creates a dentist profile for a user in the active organization',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createDentistSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Dentist profile created successfully',
      content: {
        'application/json': {
          schema: dentistResponseSchema,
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

export const getDentistsRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List dentists',
  description:
    'Retrieves a paginated list of dentists and pending invitations in the active organization. Each item includes a status field (active or pending).',
  request: {
    query: paginationQuerySchema.extend(dentistQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of dentists',
      content: {
        'application/json': {
          schema: dentistListResponseSchema,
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

export const getDentistsSummaryRoute = createRoute({
  method: 'get',
  path: '/summary',
  tags,
  summary: 'List dentists summary',
  description: 'Retrieves a lightweight list of dentists for quick selection',
  request: {
    query: paginationQuerySchema.extend({
      search: z.string().optional(),
    }),
  },
  responses: {
    200: {
      description: 'List of dentist summaries',
      content: {
        'application/json': {
          schema: dentistSummaryListResponseSchema,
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

export const getDentistRoute = createRoute({
  method: 'get',
  path: '/{dentistId}',
  tags,
  summary: 'Get dentist details',
  description: 'Retrieves full profile details of a specific dentist',
  request: {
    params: createUuidParamSchema('dentistId'),
  },
  responses: {
    200: {
      description: 'Dentist details',
      content: {
        'application/json': {
          schema: dentistResponseSchema,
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
      description: 'Dentist not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getDentistScheduleRoute = createRoute({
  method: 'get',
  path: '/{dentistId}/schedule',
  tags,
  summary: 'Get dentist schedule',
  description: 'Retrieves the schedule/appointments for a dentist within a date range',
  request: {
    params: createUuidParamSchema('dentistId'),
    query: scheduleQuerySchema,
  },
  responses: {
    200: {
      description: 'Dentist schedule',
      content: {
        'application/json': {
          schema: dentistScheduleResponseSchema,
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
    404: {
      description: 'Dentist not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateDentistRoute = createRoute({
  method: 'patch',
  path: '/{dentistId}',
  tags,
  summary: 'Update dentist profile',
  description: 'Updates an existing dentist profile',
  request: {
    params: createUuidParamSchema('dentistId'),
    body: {
      content: {
        'application/json': {
          schema: updateDentistSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Dentist profile updated successfully',
      content: {
        'application/json': {
          schema: dentistResponseSchema,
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
      description: 'Dentist not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteDentistRoute = createRoute({
  method: 'delete',
  path: '/{dentistId}',
  tags,
  summary: 'Archive dentist profile',
  description: 'Archives a dentist profile and hard-deletes only future appointments',
  request: {
    params: createUuidParamSchema('dentistId'),
  },
  responses: {
    204: {
      description: 'Dentist profile archived successfully',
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
      description: 'Dentist not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const restoreDentistRoute = createRoute({
  method: 'post',
  path: '/{dentistId}/restore',
  tags,
  summary: 'Restore dentist profile',
  description: 'Restores an archived dentist profile',
  request: {
    params: createUuidParamSchema('dentistId'),
  },
  responses: {
    200: {
      description: 'Dentist profile restored successfully',
      content: {
        'application/json': {
          schema: dentistResponseSchema,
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
    404: {
      description: 'Dentist not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getEligibleMembersRoute = createRoute({
  method: 'get',
  path: '/eligible-members',
  tags,
  summary: 'Get eligible members',
  description: 'Retrieves organization members who are not already dentists',
  responses: {
    200: {
      description: 'List of eligible members',
      content: {
        'application/json': {
          schema: eligibleMembersResponseSchema,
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

export const promoteMemberRoute = createRoute({
  method: 'post',
  path: '/promote-member',
  tags,
  summary: 'Promote member to dentist',
  description:
    'Promotes an organization member to dentist. For admin roles (owner, admin, receptionist), only adds to dentists table. For member role, changes role to dentist.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: promoteMemberSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Member promoted to dentist successfully',
      content: {
        'application/json': {
          schema: dentistResponseSchema,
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
    404: {
      description: 'Member not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
