import { swaggerUI } from '@hono/swagger-ui';
import { OpenAPIHono } from '@hono/zod-openapi';

import { env } from '../../config/env';
import type { Database } from '../../db';
import { validationHook } from '../../lib/openapi-hook';
import { protectedFeatures, publicFeatures } from './registry';

export const createV1Routes = (db: Database) => {
  const v1 = new OpenAPIHono({ defaultHook: validationHook });
  const baseUrl = env.BETTER_AUTH_URL;

  v1.openAPIRegistry.registerComponent('securitySchemes', 'cookieAuth', {
    type: 'apiKey',
    in: 'cookie',
    name: 'better-auth.session_token',
    description: 'Session cookie from Better Auth (automatically set after login)',
  });

  publicFeatures.forEach((feature) => {
    const routes = feature.routes();
    v1.route(feature.path, routes);
  });

  protectedFeatures.forEach((feature) => {
    const routes = feature.routes(db);
    v1.route(feature.path, routes);
  });

  v1.doc('/openapi.json', {
    openapi: '3.0.0',
    info: {
      title: 'Naab API (Business Endpoints Only)',
      version: '1.0.0',
      description:
        'Naab API - Business endpoints only. For complete API with auth, use /api/openapi.json',
    },
    servers: [
      {
        url: `${baseUrl}/api/v1`,
        description: 'API server',
      },
    ],
    tags: [
      {
        name: 'Health',
        description: '✅ Health check endpoints (public)',
      },
      {
        name: 'Clinics',
        description: '🏥 Clinic management (🔒 requires authentication)',
      },
    ],
    security: [],
  });

  v1.get('/docs', swaggerUI({ url: '/api/openapi.json' }));

  return v1;
};
