import { cors } from 'hono/cors';
import { etag } from 'hono/etag';
import { prettyJSON } from 'hono/pretty-json';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import { timing } from 'hono/timing';
import { rateLimiter } from 'hono-rate-limiter';
import { swaggerUI } from '@hono/swagger-ui';
import { OpenAPIHono } from '@hono/zod-openapi';

import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { createV1Routes } from './api/v1';
import { auth } from './config/auth';
import { RATE_LIMIT } from './config/constants';
import { env } from './config/env';
import { logger, requestLogger } from './config/logger';
import {
  addSentryRequestContext,
  clearSentryUserContext,
  initSentry,
  setSentryUserContext,
  setupSentryErrorHandler,
  trackJourneyRequestEnd,
  trackJourneyRequestStart,
} from './config/sentry';
import { checkDatabaseHealth, closeDatabaseConnection, db } from './db';
import { validationHook } from './lib/openapi-hook';
import { startExportJobRunner, stopExportJobRunner } from './lib/exports/runner';
import { startScheduledJobs, stopScheduledJobs } from './lib/scheduled-jobs';
import { errorHandler, notFoundHandler } from './middlewares/error-handler';
import type { AppVariables } from './types/hono';

initSentry();

const app = new OpenAPIHono<{ Variables: AppVariables }>({
  defaultHook: validationHook,
});

setupSentryErrorHandler(app);

app.use(
  '*',
  secureHeaders({
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use('*', requestId());
app.use('*', timing());
app.use('*', requestLogger());
app.use('*', async (c, next) => {
  const startedAt = performance.now();
  const method = c.req.method;
  const path = c.req.path;
  const requestId = c.req.header('x-request-id') || undefined;
  const userAgent = c.req.header('user-agent') || undefined;

  addSentryRequestContext(c);
  trackJourneyRequestStart({ method, path, requestId, userAgent });

  try {
    await next();
  } finally {
    trackJourneyRequestEnd({
      method,
      path,
      requestId,
      userAgent,
      status: c.res.status,
      durationMs: Math.round(performance.now() - startedAt),
    });
  }
});

if (env.NODE_ENV === 'production' && (!env.CORS_ORIGIN || env.CORS_ORIGIN === '*')) {
  logger.warn('⚠️  CORS is set to wildcard (*) in production - this is a security risk!');
}

const corsOrigins = env.CORS_ORIGIN
  ? env.CORS_ORIGIN.split(',').map((origin) => origin.trim())
  : ['*'];

app.use(
  '*',
  cors({
    origin: corsOrigins.length === 1 && corsOrigins[0] ? corsOrigins[0] : corsOrigins,
    credentials: true,
  })
);

app.use('*', async (c, next) => {
  if (c.req.path.endsWith('/stream')) {
    return next();
  }
  return etag()(c, next);
});

if (env.NODE_ENV === 'development') {
  app.use('*', prettyJSON());
}

app.use(
  '/api/auth/*',
  rateLimiter({
    windowMs: RATE_LIMIT.WINDOW_MS,
    limit: RATE_LIMIT.MAX_REQUESTS,
    standardHeaders: 'draft-7',
    keyGenerator: (c) => {
      const ip =
        c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
        c.req.header('x-real-ip') ||
        'rate-limit-fallback';
      return ip;
    },
  })
);

app.use('*', async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });

  if (!session) {
    clearSentryUserContext();
    c.set('user', null);
    c.set('session', null);
    c.set('activeOrganizationId', null);
    return next();
  }

  c.set('user', session.user);
  c.set('session', session.session);

  const sessionData = session.session as typeof session.session & {
    activeOrganizationId?: string | null | undefined;
  };
  const activeOrganizationId = sessionData.activeOrganizationId || null;

  c.set('activeOrganizationId', activeOrganizationId);

  setSentryUserContext({
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    activeOrganizationId,
  });

  return next();
});

app.on(['POST', 'GET'], '/api/auth/*', async (c) => {
  return auth.handler(c.req.raw);
});

const v1Router = createV1Routes(db);

app.get('/api/openapi.json', async (c) => {
  const { generateCombinedOpenAPISchema } = await import('./lib/openapi');
  const combinedSchema = await generateCombinedOpenAPISchema(v1Router);
  return c.json(combinedSchema);
});

app.get('/api-docs', swaggerUI({ url: '/api/openapi.json' }));

app.route('/api/v1', v1Router);

app.onError(errorHandler);
app.notFound(notFoundHandler);

const port = parseInt(env.PORT);
const host = env.HOST;

logger.info(`Environment: ${env.NODE_ENV}`);
logger.info(`Log Level: ${env.LOG_LEVEL}`);

try {
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`);
} catch (error) {
  logger.warn('Could not ensure pgcrypto extension', error);
}

try {
  await migrate(db, { migrationsFolder: './src/db/migrations' });
} catch (error) {
  logger.error('Migration failed:', error);
  process.exit(1);
}

const dbHealth = await checkDatabaseHealth();
if (!dbHealth.connected) {
  logger.error('Cannot start server: Database connection failed');
  logger.error(`Error: ${dbHealth.error}`);
  process.exit(1);
}
logger.info(`Database connected (latency: ${dbHealth.latency}ms)`);

const server = Bun.serve({
  port,
  hostname: host,
  fetch: app.fetch,
});

(globalThis as unknown as { __bunServer: typeof server }).__bunServer = server;

logger.info(`Server running at http://${host}:${port}`);

startScheduledJobs(db);
await startExportJobRunner(db);

const SHUTDOWN_TIMEOUT = 30000;

const shutdown = async (signal: string) => {
  logger.info(`${signal} received, starting graceful shutdown...`);

  const timeoutId = setTimeout(() => {
    logger.error('Graceful shutdown timeout exceeded, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT);

  try {
    server.stop();
    logger.info('Server stopped accepting new connections');

    stopScheduledJobs();
    stopExportJobRunner();

    await closeDatabaseConnection();

    clearTimeout(timeoutId);
    logger.info('Graceful shutdown complete');
    process.exit(0);
  } catch (error) {
    clearTimeout(timeoutId);
    logger.error('Error during shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
