import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  conflictErrorSchema,
  notFoundErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import {
  linkPatientResponseSchema,
  linkPatientSchema,
  patientClinicsResponseSchema,
  patientNotificationsQuerySchema,
  patientNotificationsResponseSchema,
  patientProfileResponseSchema,
  patientVisitsQuerySchema,
  patientVisitsResponseSchema,
} from './patient-portal.schema';

const tags = ['Patient Portal'];

export const linkPatientRoute = createRoute({
  method: 'post',
  path: '/link',
  tags,
  summary: 'Link patient record',
  description: 'Links a patient record to the current user via invite code or QR token',
  request: {
    body: {
      content: {
        'application/json': {
          schema: linkPatientSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Patient linked successfully',
      content: { 'application/json': { schema: linkPatientResponseSchema } },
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
      description: 'Invalid link code or token',
      content: { 'application/json': { schema: notFoundErrorSchema } },
    },
    409: {
      description: 'Patient already linked to another account',
      content: { 'application/json': { schema: conflictErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getMyVisitsRoute = createRoute({
  method: 'get',
  path: '/visits',
  tags,
  summary: 'Get my visits',
  description: 'Retrieves all visits across all clinics for the current patient',
  request: {
    query: patientVisitsQuerySchema,
  },
  responses: {
    200: {
      description: 'List of visits',
      content: { 'application/json': { schema: patientVisitsResponseSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getMyClinicsRoute = createRoute({
  method: 'get',
  path: '/clinics',
  tags,
  summary: 'Get my clinics',
  description: 'Retrieves all clinics where the current user has linked patient records',
  responses: {
    200: {
      description: 'List of clinics',
      content: { 'application/json': { schema: patientClinicsResponseSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getMyNotificationsRoute = createRoute({
  method: 'get',
  path: '/notifications',
  tags,
  summary: 'Get my notifications',
  description: 'Retrieves notifications across all clinics for the current user',
  request: {
    query: patientNotificationsQuerySchema,
  },
  responses: {
    200: {
      description: 'List of notifications',
      content: { 'application/json': { schema: patientNotificationsResponseSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const getMyProfileRoute = createRoute({
  method: 'get',
  path: '/profile',
  tags,
  summary: 'Get my profile',
  description: 'Retrieves the current user profile and all linked patient records',
  responses: {
    200: {
      description: 'User profile with linked patients',
      content: { 'application/json': { schema: patientProfileResponseSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
