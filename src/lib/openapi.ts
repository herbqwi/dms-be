import type { OpenAPIHono } from '@hono/zod-openapi';

import { auth } from '../config/auth';
import { env } from '../config/env';

export const generateCombinedOpenAPISchema = async (v1Router: OpenAPIHono) => {
  const authSchema = await auth.api.generateOpenAPISchema();
  const baseUrl = env.BETTER_AUTH_URL;

  const dmsSchema = v1Router.getOpenAPIDocument({
    openapi: '3.0.0',
    info: {
      title: 'Naab App API',
      version: '1.0.0',
      description: 'Naab App - Dental Management System API',
    },
    servers: [
      {
        url: `${baseUrl}/api/v1`,
        description: 'API server',
      },
    ],
  });

  const combinedSchema = {
    openapi: '3.0.0',
    info: {
      title: 'Naab App Complete API',
      version: '1.0.0',
      description:
        'Complete API documentation for Naab App including authentication and business endpoints',
    },
    servers: [
      {
        url: baseUrl,
        description: 'API server',
      },
    ],
    paths: {
      ...Object.fromEntries(
        Object.entries(authSchema.paths || {}).map(([path, methods]) => [
          `/api/auth${path}`,
          methods,
        ])
      ),
      ...Object.fromEntries(
        Object.entries(dmsSchema.paths || {}).map(([path, methods]) => [`/api/v1${path}`, methods])
      ),
    },
    components: {
      schemas: {
        ...(authSchema.components?.schemas || {}),
        ...(dmsSchema.components?.schemas || {}),
      },
      securitySchemes: {
        ...(authSchema.components?.securitySchemes || {}),
        ...(dmsSchema.components?.securitySchemes || {}),
      },
    },
    tags: [...(authSchema.tags || []), ...(dmsSchema.tags || [])],
  };

  return combinedSchema;
};
