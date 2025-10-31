import type { OpenAPIHono } from '@hono/zod-openapi';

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
  app: OpenAPIHono,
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

export const createMockUser = () => ({
  id: crypto.randomUUID(),
  name: 'Test User',
  email: `test-${Date.now()}@example.com`,
  emailVerified: true,
  image: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createMockSession = (userId: string) => ({
  id: crypto.randomUUID(),
  expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  token: crypto.randomUUID(),
  createdAt: new Date(),
  updatedAt: new Date(),
  ipAddress: '127.0.0.1',
  userAgent: 'test-agent',
  userId,
  activeClinicId: null,
});

export const createMockClinic = (ownerId: string) => ({
  id: crypto.randomUUID(),
  name: `Test Clinic ${Date.now()}`,
  description: 'Test clinic description',
  ownerId,
  phone: '+1234567890',
  address: '123 Test St',
  logo: null,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const createMockBranch = (clinicId: string) => ({
  id: crypto.randomUUID(),
  name: `Test Branch ${Date.now()}`,
  code: `BR${Date.now()}`,
  phone: '+1234567890',
  email: `branch${Date.now()}@example.com`,
  address: '123 Test St',
  city: 'Test City',
  state: 'Test State',
  postalCode: '12345',
  country: 'Test Country',
  isMain: false,
  isActive: true,
  clinicId,
  createdAt: new Date(),
  updatedAt: new Date(),
});

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const randomString = (length = 10) => {
  return Math.random()
    .toString(36)
    .substring(2, 2 + length);
};
