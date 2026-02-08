import { cors } from 'hono/cors';
import { etag } from 'hono/etag';
import { prettyJSON } from 'hono/pretty-json';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import { timing } from 'hono/timing';
import { swaggerUI } from '@hono/swagger-ui';
import { OpenAPIHono } from '@hono/zod-openapi';

import { createV1Routes } from './api/v1';
import { auth } from './auth';
import { env } from './config/env';
import { logger, requestLogger } from './config/logger';
import { db } from './db';
import { validationHook } from './lib/openapi-hook';
import { errorHandler, notFoundHandler } from './middlewares/error-handler';
import { rateLimiter } from './middlewares/rate-limiter';
import { sessionMiddleware, invalidateSessionCache, getSessionToken, clearAllSessionCache } from './middlewares/session';
import type { AppVariables } from './types/hono';

const parseCorsOrigins = (): string | string[] => {
  if (env.NODE_ENV === 'production' && (!env.CORS_ORIGIN || env.CORS_ORIGIN === '*')) {
    logger.warn('CORS is set to wildcard (*) in production - this is a security risk!');
  }

  const origins = env.CORS_ORIGIN
    ? env.CORS_ORIGIN.split(',').map((origin) => origin.trim())
    : ['*'];

  return origins.length === 1 && origins[0] ? origins[0] : origins;
};

export const createApp = () => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>({
    defaultHook: validationHook,
  });

  // --- Security & request metadata ---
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

  // --- Logging ---
  app.use('*', requestLogger());

  // --- CORS ---
  app.use(
    '*',
    cors({
      origin: parseCorsOrigins(),
      credentials: true,
    })
  );

  // --- Caching (skip SSE streams) ---
  app.use('*', async (c, next) => {
    if (c.req.path.endsWith('/stream')) {
      return next();
    }
    return etag()(c, next);
  });

  // --- Development helpers ---
  if (env.NODE_ENV === 'development') {
    app.use('*', prettyJSON());
  }

  // --- Rate limiting (auth endpoints) ---
  app.use('/api/auth/*', rateLimiter());

  // --- Session resolution ---
  app.use('*', sessionMiddleware);

  // --- Auth handler ---
  app.on(['POST', 'GET'], '/api/auth/*', async (c) => {
    // #region agent log
    if (c.req.method === 'POST') { fetch('http://127.0.0.1:7252/ingest/e708b8b2-a866-421d-8c08-d0328dbfe069',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'app.ts:AUTH_HANDLER',message:'POST auth request',data:{path:c.req.path,method:c.req.method,activeOrgFromMiddleware:c.get('activeOrganizationId')},hypothesisId:'D',timestamp:Date.now()})}).catch(()=>{}); }
    // #endregion
    const isSetActive = c.req.path === '/api/auth/organization/set-active' && c.req.method === 'POST';

    if (isSetActive) {
      clearAllSessionCache();
      // #region agent log
      fetch('http://127.0.0.1:7252/ingest/e708b8b2-a866-421d-8c08-d0328dbfe069',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'app.ts:CACHE_CLEARED_BEFORE',message:'Session cache CLEARED BEFORE set-active',data:{},hypothesisId:'C_FIX',timestamp:Date.now()})}).catch(()=>{});
      // #endregion
    }

    const response = await auth.handler(c.req.raw);

    if (isSetActive && response.ok) {
      clearAllSessionCache();
      // #region agent log
      fetch('http://127.0.0.1:7252/ingest/e708b8b2-a866-421d-8c08-d0328dbfe069',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'app.ts:CACHE_CLEARED_AFTER',message:'Session cache CLEARED AFTER set-active',data:{},hypothesisId:'C_FIX',timestamp:Date.now()})}).catch(()=>{});
      // #endregion
    }

    return response;
  });

  // --- API routes ---
  const v1Router = createV1Routes(db);
  app.route('/api/v1', v1Router);

  // --- OpenAPI & Swagger docs ---
  app.get('/api/openapi.json', async (c) => {
    const { generateCombinedOpenAPISchema } = await import('./lib/openapi');
    const combinedSchema = await generateCombinedOpenAPISchema(v1Router);
    return c.json(combinedSchema);
  });
  app.get('/api-docs', swaggerUI({ url: '/api/openapi.json' }));

  // --- Error handling ---
  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
};
