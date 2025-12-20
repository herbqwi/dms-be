import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestAppointment,
  createTestDentist,
  createTestPatient,
  createTestUser,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

describe('Dentists API', () => {
  let db: TestDatabase;
  let client: Sql;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;

    const context = await createFullTestContext(db, { plan: 'professional' });
    organizationId = context.organization.id;
    userId = context.user.id;
    cleanup = context.cleanup;
  });

  afterAll(async () => {
    await cleanup();
    await client.end();
  });

  describe('POST /dentists - Create dentist', () => {
    test('should create dentist with valid data', async () => {
      const newUser = await createTestUser(db, { name: 'Dr. New Dentist' });
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', '/dentists', {
        body: {
          userId: newUser.id,
          licenseNumber: 'LIC-12345',
          specialization: 'Orthodontics',
          phone: '+1234567890',
          bio: 'Expert in braces and aligners',
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('licenseNumber', 'LIC-12345');
      expect(response.body).toHaveProperty('specialization', 'Orthodontics');
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'POST', '/dentists', {
        body: {
          userId: 'some-user-id',
          licenseNumber: 'LIC-99999',
        },
      });

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'POST', '/dentists', {
        body: {
          userId: 'some-user-id',
          licenseNumber: 'LIC-99999',
        },
      });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /dentists - List dentists', () => {
    beforeAll(async () => {
      await createTestDentist(db, organizationId);
      await createTestDentist(db, organizationId);
    });

    test('should list dentists with pagination', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dentists', {
        query: { page: '1', limit: '10' },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('meta');
      expect(Array.isArray((response.body as { data: unknown[] }).data)).toBe(true);
    });

    test('should filter dentists by specialization', async () => {
      const specialDentist = await createTestDentist(db, organizationId, undefined, {
        specialization: 'Pediatric Dentistry',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dentists', {
        query: { specialization: 'Pediatric Dentistry' },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((d) => d.id === specialDentist.id)).toBe(true);
    });
  });

  describe('GET /dentists/summary - List dentists summary', () => {
    test('should return lightweight dentist list', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dentists/summary');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
    });
  });

  describe('GET /dentists/:dentistId - Get dentist', () => {
    let testDentistId: string;

    beforeAll(async () => {
      const testDentist = await createTestDentist(db, organizationId, undefined, {
        licenseNumber: 'GET-TEST-LIC',
      });
      testDentistId = testDentist.id;
    });

    test('should get dentist by id', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/dentists/${testDentistId}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id', testDentistId);
      expect(response.body).toHaveProperty('licenseNumber', 'GET-TEST-LIC');
    });

    test('should return 404 for non-existent dentist', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'GET', `/dentists/${fakeId}`);

      expect(response.status).toBe(404);
    });

    test('should return 403 for dentist from another organization', async () => {
      const otherContext = await createFullTestContext(db, { plan: 'professional' });
      const otherDentist = await createTestDentist(db, otherContext.organization.id);

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/dentists/${otherDentist.id}`);

      expect(response.status).toBe(403);

      await db.delete(schema.dentist).where(eq(schema.dentist.id, otherDentist.id));
      await otherContext.cleanup();
    });
  });

  describe('GET /dentists/:dentistId/schedule - Get dentist schedule', () => {
    let scheduleDentistId: string;

    beforeAll(async () => {
      const testDentist = await createTestDentist(db, organizationId);
      scheduleDentistId = testDentist.id;

      const testPatient = await createTestPatient(db, organizationId);

      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(10, 0, 0, 0);

      await createTestAppointment(db, organizationId, testPatient.id, scheduleDentistId, {
        startTime: tomorrow,
        endTime: new Date(tomorrow.getTime() + 60 * 60 * 1000),
      });
    });

    test('should get dentist schedule with date range', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const startDate = new Date();
      const endDate = new Date();
      endDate.setDate(endDate.getDate() + 7);

      const response = await testRoute(app, 'GET', `/dentists/${scheduleDentistId}/schedule`, {
        query: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('dentistId');
      expect(response.body).toHaveProperty('slots');
    });

    test('should return 404 for non-existent dentist', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'GET', `/dentists/${fakeId}/schedule`, {
        query: {
          startDate: new Date().toISOString(),
          endDate: new Date().toISOString(),
        },
      });

      expect(response.status).toBe(404);
    });
  });

  describe('PATCH /dentists/:dentistId - Update dentist', () => {
    let updateDentistId: string;

    beforeAll(async () => {
      const testDentist = await createTestDentist(db, organizationId, undefined, {
        licenseNumber: 'UPDATE-LIC',
      });
      updateDentistId = testDentist.id;
    });

    test('should update dentist', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'PATCH', `/dentists/${updateDentistId}`, {
        body: {
          specialization: 'Endodontics',
          bio: 'Root canal specialist',
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('specialization', 'Endodontics');
      expect(response.body).toHaveProperty('bio', 'Root canal specialist');
    });

    test('should return 404 for non-existent dentist', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'PATCH', `/dentists/${fakeId}`, {
        body: { specialization: 'Test' },
      });

      expect(response.status).toBe(404);
    });
  });

  describe('DELETE /dentists/:dentistId - Delete dentist', () => {
    test('should delete dentist', async () => {
      const testDentist = await createTestDentist(db, organizationId);
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'DELETE', `/dentists/${testDentist.id}`);

      expect(response.status).toBe(204);

      const getResponse = await testRoute(app, 'GET', `/dentists/${testDentist.id}`);
      expect(getResponse.status).toBe(404);
    });

    test('should return 404 for non-existent dentist', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'DELETE', `/dentists/${fakeId}`);

      expect(response.status).toBe(404);
    });
  });
});
