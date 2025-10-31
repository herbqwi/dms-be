import { Hono } from 'hono';

import { checkDatabaseHealth } from '../../../db';
import { getCurrentUTC } from '../../../lib/timestamps';
import { createSuccessResponse } from '../../../types/api';

export const createHealthRoutes = () => {
  const healthRoutes = new Hono();

  healthRoutes.get('/', (c) => {
    return c.json(
      createSuccessResponse({
        status: 'ok',
        timestamp: getCurrentUTC(),
        uptime: process.uptime(),
      })
    );
  });

  healthRoutes.get('/detailed', async (c) => {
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
      })
    );
  });

  healthRoutes.get('/readiness', async (c) => {
    const dbHealth = await checkDatabaseHealth();

    if (!dbHealth.connected) {
      return c.json(
        createSuccessResponse(
          {
            ready: false,
            checks: {
              database: false,
            },
          },
          'Service not ready'
        ),
        503 as never
      );
    }

    return c.json(
      createSuccessResponse({
        ready: true,
        checks: {
          database: true,
        },
      })
    );
  });

  healthRoutes.get('/liveness', (c) => {
    return c.json(
      createSuccessResponse({
        alive: true,
      })
    );
  });

  return healthRoutes;
};
