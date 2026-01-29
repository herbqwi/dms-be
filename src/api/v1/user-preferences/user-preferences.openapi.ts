import { createRoute } from '@hono/zod-openapi';

import {
  badRequestErrorSchema,
  unauthorizedErrorSchema,
} from '../../../lib/error-schema';
import {
  updateUserPreferencesSchema,
  userPreferencesResponseSchema,
} from './user-preferences.schema';

const tags = ['User Preferences'];

export const getUserPreferencesRoute = createRoute({
  method: 'get',
  path: '/',
  tags,
  summary: 'Get user preferences',
  description: 'Retrieves the preferences for the currently authenticated user',
  responses: {
    200: {
      description: 'User preferences',
      content: {
        'application/json': {
          schema: userPreferencesResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});

export const updateUserPreferencesRoute = createRoute({
  method: 'patch',
  path: '/',
  tags,
  summary: 'Update user preferences',
  description: 'Updates the preferences for the currently authenticated user',
  request: {
    body: {
      content: {
        'application/json': {
          schema: updateUserPreferencesSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Updated user preferences',
      content: {
        'application/json': {
          schema: userPreferencesResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request - validation error',
      content: { 'application/json': { schema: badRequestErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: unauthorizedErrorSchema } },
    },
  },
  security: [{ cookieAuth: [] }],
});
