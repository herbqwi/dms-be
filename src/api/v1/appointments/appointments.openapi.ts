import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  conflictErrorSchema,
  forbiddenErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import { paginationQuerySchema } from '../../../lib/pagination';
import { createUuidParamSchema } from '../../../lib/schema-helpers';
import {
  appointmentListResponseSchema,
  appointmentQuerySchema,
  appointmentResponseSchema,
  checkConflictResponseSchema,
  checkConflictSchema,
  createAppointmentSchema,
  updateAppointmentSchema,
} from './appointments.schema';

const tags = ['Appointments'];

export const createAppointmentRoute = createRoute({
  method: 'post',
  path: '/',
  tags,
  summary: 'Create a new appointment',
  description: 'Creates a new appointment for a patient with a dentist',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createAppointmentSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Appointment created successfully',
      content: {
        'application/json': {
          schema: appointmentResponseSchema,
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

export const getAppointmentsRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'List appointments',
  description:
    'Retrieves a paginated list of appointments with optional filters, including read-only metadata for archived references',
  request: {
    query: paginationQuerySchema.extend(appointmentQuerySchema.shape),
  },
  responses: {
    200: {
      description: 'List of appointments',
      content: {
        'application/json': {
          schema: appointmentListResponseSchema,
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

export const getAppointmentRoute = createRoute({
  method: 'get',
  path: '/{appointmentId}',
  tags,
  summary: 'Get appointment details',
  description: 'Retrieves full details of a specific appointment',
  request: {
    params: createUuidParamSchema('appointmentId'),
  },
  responses: {
    200: {
      description: 'Appointment details',
      content: {
        'application/json': {
          schema: appointmentResponseSchema,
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
      description: 'Appointment not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateAppointmentRoute = createRoute({
  method: 'patch',
  path: '/{appointmentId}',
  tags,
  summary: 'Update appointment',
  description: 'Updates an existing appointment (reschedule, change status, add notes)',
  request: {
    params: createUuidParamSchema('appointmentId'),
    body: {
      content: {
        'application/json': {
          schema: updateAppointmentSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Appointment updated successfully',
      content: {
        'application/json': {
          schema: appointmentResponseSchema,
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
      description: 'Appointment not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const deleteAppointmentRoute = createRoute({
  method: 'delete',
  path: '/{appointmentId}',
  tags,
  summary: 'Cancel appointment',
  description: 'Soft deletes an appointment by setting its status to cancelled',
  request: {
    params: createUuidParamSchema('appointmentId'),
  },
  responses: {
    204: {
      description: 'Appointment cancelled successfully',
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
      description: 'Appointment not found',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const checkConflictRoute = createRoute({
  method: 'post',
  path: '/check-conflict',
  tags,
  summary: 'Check appointment time conflicts',
  description:
    'Checks if a proposed appointment time conflicts with existing appointments for the patient or dentist',
  request: {
    body: {
      content: {
        'application/json': {
          schema: checkConflictSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'No conflicts found',
      content: {
        'application/json': {
          schema: checkConflictResponseSchema,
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
    409: {
      description: 'Time conflict detected - patient or dentist has overlapping appointment',
      content: { 'application/json': { schema: conflictErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
