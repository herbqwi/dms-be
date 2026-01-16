import { createRoute } from '@hono/zod-openapi';

import { badRequestErrorSchema, unauthorizedErrorSchema } from '../../../lib/error-schema';
import { organizationListResponseSchema } from './organizations.schema';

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
