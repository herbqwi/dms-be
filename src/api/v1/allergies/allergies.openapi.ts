import { createRoute, z } from '@hono/zod-openapi';

import { authErrorResponses, commonErrorResponses } from '../../../lib/error-schema';
import {
  allergyListResponseSchema,
  allergyResponseSchema,
  assignPatientAllergiesSchema,
  createAllergySchema,
  getAllergiesQuerySchema,
  patientAllergiesResponseSchema,
  updateAllergySchema,
} from './allergies.schema';

const allergyIdParam = z.object({
  allergyId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
});

const patientIdParam = z.object({
  patientId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
});

const patientAllergyParams = z.object({
  patientId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
  allergyId: z.uuid().openapi({ example: '123e4567-e89b-12d3-a456-426614174000' }),
});

export const createAllergyRoute = createRoute({
  method: 'post',
  path: '/',
  tags: ['Allergies'],
  summary: 'Create a new allergy',
  request: {
    body: {
      content: {
        'application/json': {
          schema: createAllergySchema,
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Allergy created successfully',
      content: {
        'application/json': {
          schema: allergyResponseSchema,
        },
      },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    409: commonErrorResponses[409],
  },
  security: [{ cookieAuth: [] }],
});

export const getAllergiesRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['Allergies'],
  summary: 'Get all allergies for active organization',
  request: {
    query: getAllergiesQuerySchema,
  },
  responses: {
    200: {
      description: 'Allergies retrieved successfully',
      content: {
        'application/json': {
          schema: allergyListResponseSchema,
        },
      },
    },
    ...authErrorResponses,
  },
  security: [{ cookieAuth: [] }],
});

export const updateAllergyRoute = createRoute({
  method: 'patch',
  path: '/{allergyId}',
  tags: ['Allergies'],
  summary: 'Update an allergy',
  request: {
    params: allergyIdParam,
    body: {
      content: {
        'application/json': {
          schema: updateAllergySchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Allergy updated successfully',
      content: {
        'application/json': {
          schema: allergyResponseSchema,
        },
      },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
    409: commonErrorResponses[409],
  },
  security: [{ cookieAuth: [] }],
});

export const deleteAllergyRoute = createRoute({
  method: 'delete',
  path: '/{allergyId}',
  tags: ['Allergies'],
  summary: 'Delete an allergy',
  request: {
    params: allergyIdParam,
  },
  responses: {
    204: {
      description: 'Allergy deleted successfully',
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const getPatientAllergiesRoute = createRoute({
  method: 'get',
  path: '/patient/{patientId}',
  tags: ['Allergies'],
  summary: 'Get allergies assigned to a patient',
  request: {
    params: patientIdParam,
  },
  responses: {
    200: {
      description: 'Patient allergies retrieved successfully',
      content: {
        'application/json': {
          schema: patientAllergiesResponseSchema,
        },
      },
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const assignPatientAllergiesRoute = createRoute({
  method: 'put',
  path: '/patient/{patientId}',
  tags: ['Allergies'],
  summary: 'Assign allergies to a patient (bulk replace)',
  request: {
    params: patientIdParam,
    body: {
      content: {
        'application/json': {
          schema: assignPatientAllergiesSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Patient allergies updated successfully',
      content: {
        'application/json': {
          schema: patientAllergiesResponseSchema,
        },
      },
    },
    400: commonErrorResponses[400],
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});

export const removePatientAllergyRoute = createRoute({
  method: 'delete',
  path: '/patient/{patientId}/{allergyId}',
  tags: ['Allergies'],
  summary: 'Remove an allergy from a patient',
  request: {
    params: patientAllergyParams,
  },
  responses: {
    204: {
      description: 'Allergy removed from patient successfully',
    },
    401: commonErrorResponses[401],
    403: commonErrorResponses[403],
    404: commonErrorResponses[404],
  },
  security: [{ cookieAuth: [] }],
});
