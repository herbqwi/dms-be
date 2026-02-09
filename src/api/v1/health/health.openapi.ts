import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';

import { checkDatabaseHealth } from '../../../db';
import { getCurrentUTC } from '../../../lib/timestamps';
import { createSuccessResponse } from '../../../types/api';

const healthResponseSchema = z.object({
  status: z.string().openapi({ example: 'ok' }),
  timestamp: z.string().openapi({ example: '2024-10-18T12:00:00.000Z' }),
  uptime: z.number().openapi({ example: 100.5 }),
});

const detailedHealthResponseSchema = healthResponseSchema.extend({
  memory: z.object({
    rss: z.number(),
    heapTotal: z.number(),
    heapUsed: z.number(),
    external: z.number(),
    arrayBuffers: z.number(),
  }),
  environment: z.string().openapi({ example: 'development' }),
  database: z.object({
    connected: z.boolean(),
    latency: z.number().optional(),
    error: z.string().optional(),
  }),
});

const healthRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['Health'],
  summary: 'Basic health check',
  description: 'Check if the API is running',
  responses: {
    200: {
      content: {
        'application/json': {
          schema: z.object({
            success: z.boolean(),
            data: healthResponseSchema,
            timestamp: z.string().optional(),
          }),
        },
      },
      description: 'API is healthy',
    },
  },
});

const detailedHealthRoute = createRoute({
  method: 'get',
  path: '/detailed',
  tags: ['Health'],
  summary: 'Detailed health check',
  description: 'Get detailed health information including database status',
  responses: {
    200: {
      content: {
        'application/json': {
          schema: z.object({
            success: z.boolean(),
            data: detailedHealthResponseSchema,
            timestamp: z.string().optional(),
          }),
        },
      },
      description: 'Detailed health information',
    },
  },
});

export const createHealthOpenAPIRoutes = () => {
  const app = new OpenAPIHono();

  app.openapi(healthRoute, (c) => {
    return c.json(
      createSuccessResponse({
        status: 'okkkkkkkkkkk',
        timestamp: getCurrentUTC(),
        uptime: process.uptime(),
      }),
      200
    );
  });

  app.openapi(detailedHealthRoute, async (c) => {
    const dbHealth = await checkDatabaseHealth();

    return c.json(
      createSuccessResponse({
        status: dbHealth.connected ? 'ok' : 'degraded',
        timestamp: getCurrentUTC(),
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        environment: process.env.NODE_ENV || 'development',
        database: {
          connected: dbHealth.connected,
          latency: dbHealth.latency,
          error: dbHealth.error,
        },
      }),
      200
    );
  });

  return app;
};
