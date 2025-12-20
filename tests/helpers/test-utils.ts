import { OpenAPIHono } from '@hono/zod-openapi';

import { appointmentsRoutes } from '../../src/api/v1/appointments';
import { branchesRoutes } from '../../src/api/v1/branches';
import { dentistsRoutes } from '../../src/api/v1/dentists';
import { invoicesRoutes } from '../../src/api/v1/invoices';
import { patientsRoutes } from '../../src/api/v1/patients';
import { subscriptionRoutes } from '../../src/api/v1/subscription';
import { treatmentPlansRoutes } from '../../src/api/v1/treatment-plans';
import type { Database } from '../../src/db';
import { createSubscriptionCache } from '../../src/lib/subscription-limits';
import { errorHandler, notFoundHandler } from '../../src/middlewares/error-handler';
import type { AppVariables } from '../../src/types/hono';

const TEST_BASE_URL = process.env.BETTER_AUTH_URL || 'http://localhost:3000';

export const createTestRequest = (
  method: string,
  path: string,
  options?: {
    body?: unknown;
    headers?: Record<string, string>;
    query?: Record<string, string>;
  }
): Request => {
  const url = new URL(path, TEST_BASE_URL);

  if (options?.query) {
    Object.entries(options.query).forEach(([key, value]) => {
      url.searchParams.append(key, value);
    });
  }

  const init: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  };

  if (options?.body) {
    init.body = JSON.stringify(options.body);
  }

  return new Request(url.toString(), init);
};

export const testRoute = async <T = unknown>(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  method: string,
  path: string,
  options?: Parameters<typeof createTestRequest>[2]
): Promise<{
  status: number;
  body: T;
  headers: Headers;
}> => {
  const req = createTestRequest(method, path, options);
  const res = await app.fetch(req);

  let body: T;
  try {
    body = (await res.json()) as T;
  } catch {
    body = (await res.text()) as T;
  }

  return {
    status: res.status,
    body,
    headers: res.headers,
  };
};

export interface TestAppOptions {
  userId?: string;
  organizationId?: string | null;
  authenticated?: boolean;
}

export const createTestApp = (db: Database, options: TestAppOptions = {}) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();

  app.use('*', async (c, next) => {
    c.set('subscriptionCache', createSubscriptionCache());

    if (options.authenticated === false) {
      c.set('user', null);
      c.set('session', null);
      c.set('activeOrganizationId', null);
    } else {
      c.set('user', {
        id: options.userId || 'test-user-id',
        name: 'Test User',
        email: 'test@example.com',
        emailVerified: true,
        image: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      c.set('session', {
        id: 'test-session-id',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        token: 'test-token',
        createdAt: new Date(),
        updatedAt: new Date(),
        ipAddress: '127.0.0.1',
        userAgent: 'test-agent',
        userId: options.userId || 'test-user-id',
        activeOrganizationId: options.organizationId ?? null,
      });
      c.set('activeOrganizationId', options.organizationId ?? null);
    }
    return next();
  });

  app.route('/patients', patientsRoutes(db));
  app.route('/dentists', dentistsRoutes(db));
  app.route('/branches', branchesRoutes(db));
  app.route('/appointments', appointmentsRoutes(db));
  app.route('/invoices', invoicesRoutes(db));
  app.route('/treatment-plans', treatmentPlansRoutes(db));
  app.route('/subscription', subscriptionRoutes(db));

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
};
