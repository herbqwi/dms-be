import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestBranch,
  createTestDentist,
  createTestPatient,
  createTestUser,
  createTestVisit,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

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
      const [newMember] = await db
        .insert(schema.member)
        .values({
          id: `member-create-dentist-${Date.now()}`,
          userId: newUser.id,
          organizationId,
          role: 'dentist',
        })
        .returning();
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', '/dentists', {
        body: {
          memberId: newMember!.id,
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

    test('should support space-separated name search terms', async () => {
      const spacedNameUser = await createTestUser(db, {
        name: 'أحمد محمد',
        email: `ahmad-mohamed-${Date.now()}@example.com`,
      });
      await createTestDentist(db, organizationId, spacedNameUser.id);
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dentists/summary', {
        query: { search: 'أحمد محمد' },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { user: { name: string } }[] }).data;
      expect(data.some((item) => item.user.name === 'أحمد محمد')).toBe(true);
    });

    test('should support latin space-separated name search terms', async () => {
      const spacedNameUser = await createTestUser(db, {
        name: 'Ahmad Mohd',
        email: `ahmad-mohd-${Date.now()}@example.com`,
      });
      await createTestDentist(db, organizationId, spacedNameUser.id);
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dentists/summary', {
        query: { search: 'Ahmad Mohd' },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { user: { name: string } }[] }).data;
      expect(data.some((item) => item.user.name === 'Ahmad Mohd')).toBe(true);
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

      const testBranch = await createTestBranch(db, organizationId);
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(10, 0, 0, 0);

      await createTestVisit(db, organizationId, testPatient.id, scheduleDentistId, testBranch.id, {
        scheduledAt: tomorrow,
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
    test(
      'should archive dentist, cancel only future visits, and support restore',
      async () => {
        const testDentist = await createTestDentist(db, organizationId);
        const testBranch = await createTestBranch(db, organizationId);
        const linkedPatient = await createTestPatient(db, organizationId, {
          primaryDentistId: testDentist.id,
        });
        const pastVisit = await createTestVisit(
          db,
          organizationId,
          linkedPatient.id,
          testDentist.id,
          testBranch.id,
          {
            scheduledAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
            status: 'completed',
          }
        );
        const futureVisit = await createTestVisit(
          db,
          organizationId,
          linkedPatient.id,
          testDentist.id,
          testBranch.id,
          {
            scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            status: 'scheduled',
          }
        );
        const app = createTestApp(db, { userId, organizationId });

        const response = await testRoute(app, 'DELETE', `/dentists/${testDentist.id}`);

        expect(response.status).toBe(204);

        const getResponse = await testRoute(app, 'GET', `/dentists/${testDentist.id}`);
        expect(getResponse.status).toBe(404);

        const [pastVisitRecord, futureVisitRecord, patientRecord] = await Promise.all([
          db.query.visit.findFirst({
            where: (v, { eq: eqOp }) => eqOp(v.id, pastVisit.id),
            columns: { id: true, status: true },
          }),
          db.query.visit.findFirst({
            where: (v, { eq: eqOp }) => eqOp(v.id, futureVisit.id),
            columns: { id: true, status: true },
          }),
          db.query.patient.findFirst({
            where: (p, { eq: eqOp }) => eqOp(p.id, linkedPatient.id),
            columns: { primaryDentistId: true },
          }),
        ]);

        expect(pastVisitRecord).toBeTruthy();
        expect(pastVisitRecord?.status).toBe('completed');
        expect(futureVisitRecord?.status).toBe('cancelled');
        expect(patientRecord?.primaryDentistId).toBeNull();

        const restoreResponse = await testRoute(app, 'POST', `/dentists/${testDentist.id}/restore`);
        expect(restoreResponse.status).toBe(200);

        const restoredGetResponse = await testRoute(app, 'GET', `/dentists/${testDentist.id}`);
        expect(restoredGetResponse.status).toBe(200);
      },
      { timeout: 15000 }
    );

    test('should return 404 for non-existent dentist', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'DELETE', `/dentists/${fakeId}`);

      expect(response.status).toBe(404);
    });
  });

  describe('DELETE /organizations/:organizationId/members/:memberId - Dentist member removal', () => {
    test('should archive dentist profile and cancel only future visits', async () => {
      const staffUser = await createTestUser(db, {
        email: `staff-dentist-${Date.now()}@example.com`,
      });
      const [staffMember] = await db
        .insert(schema.member)
        .values({
          id: `member-${Date.now()}`,
          userId: staffUser.id,
          organizationId,
          role: 'dentist',
        })
        .returning();

      const staffDentist = await createTestDentist(db, organizationId, staffUser.id);
      const testBranch = await createTestBranch(db, organizationId);
      const patientRecord = await createTestPatient(db, organizationId);
      const pastVisit = await createTestVisit(
        db,
        organizationId,
        patientRecord.id,
        staffDentist.id,
        testBranch.id,
        {
          scheduledAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
          status: 'completed',
        }
      );
      const futureVisit = await createTestVisit(
        db,
        organizationId,
        patientRecord.id,
        staffDentist.id,
        testBranch.id,
        {
          scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          status: 'scheduled',
        }
      );

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(
        app,
        'DELETE',
        `/organizations/${organizationId}/members/${staffMember?.id}`
      );

      expect(response.status).toBe(200);

      const [activeDentistRecord, pastVisitRecord, futureVisitRecord, memberRecord] =
        await Promise.all([
          db.query.dentist.findFirst({
            where: (d, { and: andOp, eq: eqOp, isNull }) =>
              andOp(eqOp(d.id, staffDentist.id), isNull(d.deletedAt)),
            columns: { id: true },
          }),
          db.query.visit.findFirst({
            where: (v, { eq: eqOp }) => eqOp(v.id, pastVisit.id),
            columns: { id: true, status: true },
          }),
          db.query.visit.findFirst({
            where: (v, { eq: eqOp }) => eqOp(v.id, futureVisit.id),
            columns: { id: true, status: true },
          }),
          db.query.member.findFirst({
            where: (m, { eq: eqOp }) => eqOp(m.id, staffMember?.id),
            columns: { id: true },
          }),
        ]);

      expect(activeDentistRecord).toBeUndefined();
      expect(pastVisitRecord).toBeTruthy();
      expect(pastVisitRecord?.status).toBe('completed');
      expect(futureVisitRecord?.status).toBe('cancelled');
      expect(memberRecord).toBeUndefined();
    });
  });
});
