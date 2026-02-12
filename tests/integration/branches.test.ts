import { and, eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestBranch,
  createTestDentist,
  createTestPatient,
  createTestVisit,
} from '../helpers/test-factories';
import type { BranchResponse, ErrorResponse, PaginatedResponse } from '../helpers/test-types';
import { createTestApp, testRoute } from '../helpers/test-utils';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

const uniqueSuffix = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

describe('Branches API', () => {
  let db: TestDatabase;
  let client: Sql;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;

    const context = await createFullTestContext(db, { plan: 'enterprise' });
    organizationId = context.organization.id;
    userId = context.user.id;
    cleanup = context.cleanup;
  });

  afterAll(async () => {
    await cleanup();
    await client.end();
  });

  describe('POST /branches - Create branch', () => {
    test('should create branch with valid data', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<BranchResponse>(app, 'POST', '/branches', {
        body: {
          name: 'Main Clinic',
          code: 'MAIN-001',
          phone: '+1234567890',
          email: 'main@clinic.com',
          address: '100 Main Street',
          city: 'New York',
          state: 'NY',
          postalCode: '10001',
          country: 'USA',
          isMain: true,
        },
      });

      expect(response.status).toBe(201);
      expect(response.body.id).toBeDefined();
      expect(response.body.name).toBe('Main Clinic');
      expect(response.body.code).toBe('MAIN-001');
      expect(response.body.isMain).toBe(true);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'POST', '/branches', {
        body: {
          name: 'Test Branch',
          code: 'TEST-001',
        },
      });

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'POST', '/branches', {
        body: {
          name: 'Test Branch',
          code: 'TEST-001',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 409 with duplicate branch code', async () => {
      const app = createTestApp(db, { userId, organizationId });

      await testRoute(app, 'POST', '/branches', {
        body: {
          name: 'First Branch',
          code: 'DUP-CODE',
        },
      });

      const response = await testRoute(app, 'POST', '/branches', {
        body: {
          name: 'Second Branch',
          code: 'DUP-CODE',
        },
      });

      expect(response.status).toBe(409);
    });

    test('should return 409 with duplicate branch name', async () => {
      const app = createTestApp(db, { userId, organizationId });

      await testRoute(app, 'POST', '/branches', {
        body: {
          name: 'Duplicate Name Branch',
          code: 'UNIQUE-001',
        },
      });

      const response = await testRoute(app, 'POST', '/branches', {
        body: {
          name: 'Duplicate Name Branch',
          code: 'UNIQUE-002',
        },
      });

      expect(response.status).toBe(409);
    });

    test('should return 400 for missing required name field', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/branches', {
        body: {
          code: 'NO-NAME',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for missing required code field', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/branches', {
        body: {
          name: 'No Code Branch',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for invalid email format', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/branches', {
        body: {
          name: 'Invalid Email Branch',
          code: 'INV-EMAIL',
          email: 'not-an-email',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for invalid phone format', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/branches', {
        body: {
          name: 'Invalid Phone Branch',
          code: 'INV-PHONE',
          phone: 'abc123',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for empty name', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/branches', {
        body: {
          name: '',
          code: 'EMPTY-NAME',
        },
      });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /branches - List branches', () => {
    beforeAll(async () => {
      const suffix = uniqueSuffix();
      await createTestBranch(db, organizationId, {
        name: `Branch A ${suffix}`,
        code: `BR-A-${suffix}`,
      });
      await createTestBranch(db, organizationId, {
        name: `Branch B ${suffix}`,
        code: `BR-B-${suffix}`,
      });
    });

    test('should list branches with pagination', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<PaginatedResponse<BranchResponse>>(app, 'GET', '/branches', {
        query: { page: '1', limit: '10' },
      });

      expect(response.status).toBe(200);
      expect(response.body.data).toBeDefined();
      expect(response.body.meta).toBeDefined();
      expect(Array.isArray(response.body.data)).toBe(true);
    });

    test('should filter by isActive', async () => {
      await createTestBranch(db, organizationId, {
        name: 'Inactive Branch',
        code: 'INACTIVE',
        isActive: false,
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<PaginatedResponse<BranchResponse>>(app, 'GET', '/branches', {
        query: { isActive: 'true' },
      });

      expect(response.status).toBe(200);
      expect(response.body.data.every((b) => b.isActive)).toBe(true);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/branches');

      expect(response.status).toBe(401);
    });

    test('should return 400 for page 0', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'GET', '/branches', {
        query: { page: '0', limit: '10' },
      });

      expect(response.status).toBe(400);
    });

    test('should handle very large page number', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<PaginatedResponse<BranchResponse>>(app, 'GET', '/branches', {
        query: { page: '9999', limit: '10' },
      });

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual([]);
    });

    test('should handle search with special characters', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<PaginatedResponse<BranchResponse>>(app, 'GET', '/branches', {
        query: { search: "Test's & Branch <>" },
      });

      expect(response.status).toBe(200);
      expect(response.body.data).toBeDefined();
    });
  });

  describe('GET /branches/:branchId - Get branch', () => {
    let testBranchId: string;

    beforeAll(async () => {
      const testBranch = await createTestBranch(db, organizationId, {
        name: 'Get Test Branch',
        code: 'GET-TEST',
      });
      testBranchId = testBranch.id;
    });

    test('should get branch by id', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<BranchResponse>(app, 'GET', `/branches/${testBranchId}`);

      expect(response.status).toBe(200);
      expect(response.body.id).toBe(testBranchId);
      expect(response.body.name).toBe('Get Test Branch');
    });

    test('should return 404 for non-existent branch', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'GET', `/branches/${fakeId}`);

      expect(response.status).toBe(404);
    });

    test('should return 403 for branch from another organization', async () => {
      const otherContext = await createFullTestContext(db, { plan: 'professional' });
      const otherBranch = await createTestBranch(db, otherContext.organization.id);

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/branches/${otherBranch.id}`);

      expect(response.status).toBe(403);

      await db.delete(schema.branch).where(eq(schema.branch.id, otherBranch.id));
      await otherContext.cleanup();
    });
  });

  describe('PATCH /branches/:branchId - Update branch', () => {
    let updateBranchId: string;

    beforeAll(async () => {
      const testBranch = await createTestBranch(db, organizationId, {
        name: 'Update Test Branch',
        code: 'UPDATE-TEST',
      });
      updateBranchId = testBranch.id;
    });

    test('should update branch', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<BranchResponse>(
        app,
        'PATCH',
        `/branches/${updateBranchId}`,
        {
          body: {
            phone: '+9999999999',
            city: 'Updated City',
          },
        }
      );

      expect(response.status).toBe(200);
      expect(response.body.phone).toBe('+9999999999');
      expect(response.body.city).toBe('Updated City');
    });

    test('should return 404 for non-existent branch', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'PATCH', `/branches/${fakeId}`, {
        body: { phone: '+1111111111' },
      });

      expect(response.status).toBe(404);
    });

    test('should return 409 when updating to duplicate code', async () => {
      await createTestBranch(db, organizationId, {
        name: 'Another Branch',
        code: 'EXISTING-CODE',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'PATCH', `/branches/${updateBranchId}`, {
        body: { code: 'EXISTING-CODE' },
      });

      expect(response.status).toBe(409);
    });
  });

  describe('DELETE /branches/:branchId - Delete branch', () => {
    test('should archive branch and cancel only future visits', async () => {
      const testBranch = await createTestBranch(db, organizationId, {
        name: 'Delete Test Branch',
        code: 'DELETE-TEST',
        isMain: false,
      });
      const testPatient = await createTestPatient(db, organizationId);
      const testDentist = await createTestDentist(db, organizationId);

      const completedVisit = await createTestVisit(
        db,
        organizationId,
        testPatient.id,
        testDentist.id,
        testBranch.id,
        {
          title: 'Completed Visit',
          scheduledAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
          status: 'completed',
        }
      );

      const futureVisit = await createTestVisit(
        db,
        organizationId,
        testPatient.id,
        testDentist.id,
        testBranch.id,
        {
          title: 'Future Visit',
          scheduledAt: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
          status: 'scheduled',
        }
      );

      const draftVisit = await createTestVisit(
        db,
        organizationId,
        testPatient.id,
        testDentist.id,
        testBranch.id,
        {
          title: 'Draft Visit',
          scheduledAt: null,
          status: 'draft',
        }
      );

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'DELETE', `/branches/${testBranch.id}`);

      expect(response.status).toBe(204);

      const getResponse = await testRoute(app, 'GET', `/branches/${testBranch.id}`);
      expect(getResponse.status).toBe(200);
      expect(getResponse.body).toHaveProperty('isActive', false);

      const completedVisitRecord = await db.query.visit.findFirst({
        where: and(
          eq(schema.visit.id, completedVisit.id),
          eq(schema.visit.organizationId, organizationId)
        ),
      });
      expect(completedVisitRecord).toBeDefined();
      expect(completedVisitRecord?.status).toBe('completed');

      const futureVisitRecord = await db.query.visit.findFirst({
        where: and(
          eq(schema.visit.id, futureVisit.id),
          eq(schema.visit.organizationId, organizationId)
        ),
      });
      expect(futureVisitRecord?.status).toBe('cancelled');

      const draftVisitRecord = await db.query.visit.findFirst({
        where: and(
          eq(schema.visit.id, draftVisit.id),
          eq(schema.visit.organizationId, organizationId)
        ),
      });
      expect(draftVisitRecord?.status).toBe('cancelled');
    });

    test('should return 404 for non-existent branch', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'DELETE', `/branches/${fakeId}`);

      expect(response.status).toBe(404);
    });

    test('should return 400 when deleting the only main branch', async () => {
      const otherContext = await createFullTestContext(db, { plan: 'enterprise' });
      const mainBranch = await createTestBranch(db, otherContext.organization.id, {
        name: 'Only Main Branch',
        code: 'ONLY-MAIN',
        isMain: true,
      });

      const app = createTestApp(db, {
        userId: otherContext.user.id,
        organizationId: otherContext.organization.id,
      });

      const response = await testRoute<ErrorResponse>(app, 'DELETE', `/branches/${mainBranch.id}`);

      expect(response.status).toBe(400);

      await db.delete(schema.branch).where(eq(schema.branch.id, mainBranch.id));
      await otherContext.cleanup();
    });

    test('should allow deleting main branch if another main branch exists', async () => {
      const otherContext = await createFullTestContext(db, { plan: 'enterprise' });
      const mainBranch1 = await createTestBranch(db, otherContext.organization.id, {
        name: 'Main Branch 1',
        code: 'MAIN-1',
        isMain: true,
      });
      const mainBranch2 = await createTestBranch(db, otherContext.organization.id, {
        name: 'Main Branch 2',
        code: 'MAIN-2',
        isMain: true,
      });

      const app = createTestApp(db, {
        userId: otherContext.user.id,
        organizationId: otherContext.organization.id,
      });

      const response = await testRoute(app, 'DELETE', `/branches/${mainBranch1.id}`);

      expect(response.status).toBe(204);

      await db.delete(schema.branch).where(eq(schema.branch.id, mainBranch2.id));
      await otherContext.cleanup();
    });
  });
});
