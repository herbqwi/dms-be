import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestBranch,
  createTestDentist,
  createTestPatient,
  createTestTreatment,
  createTestVisit,
} from '../helpers/test-factories';
import type { ErrorResponse, PaginatedResponse, PatientResponse } from '../helpers/test-types';
import { createTestApp, testRoute } from '../helpers/test-utils';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

describe('Patients API', () => {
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

  describe('POST /patients - Create patient', () => {
    test('should create patient with valid data', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', '/patients', {
        body: {
          firstName: 'John',
          lastName: 'Doe',
          email: 'john.doe@example.com',
          phone: '+1234567890',
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('firstName', 'John');
      expect(response.body).toHaveProperty('lastName', 'Doe');
      expect(response.body).toHaveProperty('email', 'john.doe@example.com');
    });

    test('should create patient with all optional fields', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', '/patients', {
        body: {
          firstName: 'Jane',
          lastName: 'Smith',
          customId: 'PAT-001',
          email: 'jane.smith@example.com',
          phone: '+9876543210',
          dateOfBirth: '1990-05-15',
          gender: 'female',
          address: '123 Main St',
          city: 'New York',
          state: 'NY',
          postalCode: '10001',
          country: 'USA',
          notes: 'VIP patient',
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('customId', 'PAT-001');
      expect(response.body).toHaveProperty('gender', 'female');
      expect(response.body).toHaveProperty('city', 'New York');
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'POST', '/patients', {
        body: {
          firstName: 'Test',
          lastName: 'User',
        },
      });

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'POST', '/patients', {
        body: {
          firstName: 'Test',
          lastName: 'User',
        },
      });

      expect(response.status).toBe(400);
      expect((response.body as { error?: { message?: string } }).error).toHaveProperty('message');
    });

    test('should return 409 with duplicate customId', async () => {
      const app = createTestApp(db, { userId, organizationId });

      await testRoute(app, 'POST', '/patients', {
        body: {
          firstName: 'First',
          lastName: 'Patient',
          customId: 'DUPLICATE-001',
        },
      });

      const response = await testRoute(app, 'POST', '/patients', {
        body: {
          firstName: 'Second',
          lastName: 'Patient',
          customId: 'DUPLICATE-001',
        },
      });

      expect(response.status).toBe(409);
    });

    test('should return 400 for missing required firstName', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/patients', {
        body: {
          lastName: 'Patient',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for missing required lastName', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/patients', {
        body: {
          firstName: 'Test',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for invalid email format', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/patients', {
        body: {
          firstName: 'Test',
          lastName: 'Patient',
          email: 'not-an-email',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for invalid gender enum', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/patients', {
        body: {
          firstName: 'Test',
          lastName: 'Patient',
          gender: 'invalid-gender',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for invalid phone format', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/patients', {
        body: {
          firstName: 'Test',
          lastName: 'Patient',
          phone: 'invalid-phone!@#',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 for invalid primaryDentistId format', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<ErrorResponse>(app, 'POST', '/patients', {
        body: {
          firstName: 'Test',
          lastName: 'Patient',
          primaryDentistId: 'not-a-uuid',
        },
      });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /patients - List patients', () => {
    beforeAll(async () => {
      await createTestPatient(db, organizationId, { firstName: 'Alice', lastName: 'Wonder' });
      await createTestPatient(db, organizationId, { firstName: 'Bob', lastName: 'Builder' });
      await createTestPatient(db, organizationId, { firstName: 'Charlie', lastName: 'Chaplin' });
    });

    test('should list patients with pagination', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/patients', {
        query: { page: '1', limit: '10' },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('meta');
      expect(Array.isArray((response.body as { data: unknown[] }).data)).toBe(true);
      expect((response.body as { meta: { total: number } }).meta.total).toBeGreaterThanOrEqual(3);
    });

    test('should search patients by name', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/patients', {
        query: { search: 'Alice' },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { firstName: string }[] }).data;
      expect(data.some((p) => p.firstName === 'Alice')).toBe(true);
    });

    test('should filter patients by visitedByDentistId', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const dentist = await createTestDentist(db, organizationId, userId);
      const testBranch = await createTestBranch(db, organizationId);

      const myPatient = await createTestPatient(db, organizationId, {
        firstName: 'VisitedByDentist',
        lastName: 'Patient',
      });
      await createTestVisit(db, organizationId, myPatient.id, dentist.id, testBranch.id);

      const otherPatient = await createTestPatient(db, organizationId, {
        firstName: 'NeverVisited',
        lastName: 'Patient',
      });

      const response = await testRoute(app, 'GET', '/patients', {
        query: { visitedByDentistId: dentist.id },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      const ids = data.map((p) => p.id);
      expect(ids).toContain(myPatient.id);
      expect(ids).not.toContain(otherPatient.id);
    });

    test('should filter patients by dashboard status', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const dentist = await createTestDentist(db, organizationId, userId);
      const testBranch = await createTestBranch(db, organizationId);

      const activePatient = await createTestPatient(db, organizationId, {
        firstName: 'StatusActive',
        lastName: 'Patient',
      });
      await createTestVisit(db, organizationId, activePatient.id, dentist.id, testBranch.id, {
        status: 'in_progress',
      });

      const followUpPatient = await createTestPatient(db, organizationId, {
        firstName: 'StatusFollowUp',
        lastName: 'Patient',
      });
      await createTestVisit(db, organizationId, followUpPatient.id, dentist.id, testBranch.id, {
        status: 'scheduled',
      });

      const completedPatient = await createTestPatient(db, organizationId, {
        firstName: 'StatusCompleted',
        lastName: 'Patient',
      });
      await createTestVisit(db, organizationId, completedPatient.id, dentist.id, testBranch.id, {
        status: 'completed',
      });

      await createTestPatient(db, organizationId, {
        firstName: 'StatusInactive',
        lastName: 'Patient',
        isActive: false,
      });

      const activeResponse = await testRoute(app, 'GET', '/patients', {
        query: { status: 'active' },
      });

      expect(activeResponse.status).toBe(200);
      const activeData = (activeResponse.body as { data: { firstName: string }[] }).data;
      expect(activeData.some((p) => p.firstName === 'StatusActive')).toBe(true);
      expect(activeData.some((p) => p.firstName === 'StatusFollowUp')).toBe(false);
      expect(activeData.some((p) => p.firstName === 'StatusCompleted')).toBe(false);
      expect(activeData.some((p) => p.firstName === 'StatusInactive')).toBe(false);

      const followUpResponse = await testRoute(app, 'GET', '/patients', {
        query: { status: 'followUp' },
      });
      const followUpData = (followUpResponse.body as { data: { firstName: string }[] }).data;
      expect(followUpData.some((p) => p.firstName === 'StatusFollowUp')).toBe(true);

      const completedResponse = await testRoute(app, 'GET', '/patients', {
        query: { status: 'completed' },
      });
      const completedData = (completedResponse.body as { data: { firstName: string }[] }).data;
      expect(completedData.some((p) => p.firstName === 'StatusCompleted')).toBe(true);

      const inactiveResponse = await testRoute(app, 'GET', '/patients', {
        query: { status: 'inactive' },
      });
      const inactiveData = (inactiveResponse.body as { data: { firstName: string }[] }).data;
      expect(inactiveData.some((p) => p.firstName === 'StatusInactive')).toBe(true);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/patients');

      expect(response.status).toBe(401);
    });

    test('should handle empty search results', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<PaginatedResponse<PatientResponse>>(
        app,
        'GET',
        '/patients',
        {
          query: { search: 'NonExistentPatientName12345' },
        }
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual([]);
      expect(response.body.meta.total).toBe(0);
    });

    test('should handle very large page number', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<PaginatedResponse<PatientResponse>>(
        app,
        'GET',
        '/patients',
        {
          query: { page: '9999', limit: '10' },
        }
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual([]);
    });

    test('should handle search with special characters', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<PaginatedResponse<PatientResponse>>(
        app,
        'GET',
        '/patients',
        {
          query: { search: "O'Connor & Smith <>" },
        }
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toBeDefined();
    });
  });

  describe('GET /patients/summary - List patients summary', () => {
    test('should return lightweight patient list', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/patients/summary');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
      const data = (response.body as { data: object[] }).data;
      if (data.length > 0) {
        expect(data[0]).toHaveProperty('id');
        expect(data[0]).toHaveProperty('firstName');
        expect(data[0]).toHaveProperty('lastName');
      }
    });

    test('should support space-separated name search terms', async () => {
      await createTestPatient(db, organizationId, {
        firstName: 'Ahmad',
        lastName: 'Mohd',
      });
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/patients/summary', {
        query: { search: 'Ahmad Mohd' },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { firstName: string; lastName: string }[] }).data;
      expect(data.some((item) => item.firstName === 'Ahmad' && item.lastName === 'Mohd')).toBe(
        true
      );
    });
  });

  describe('GET /patients/:patientId - Get patient', () => {
    let testPatientId: string;

    beforeAll(async () => {
      const testPatient = await createTestPatient(db, organizationId, {
        firstName: 'GetTest',
        lastName: 'Patient',
      });
      testPatientId = testPatient.id;
    });

    test('should get patient by id', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/patients/${testPatientId}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id', testPatientId);
      expect(response.body).toHaveProperty('firstName', 'GetTest');
    });

    test('should return 404 for non-existent patient', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'GET', `/patients/${fakeId}`);

      expect(response.status).toBe(404);
    });

    test('should return 403 for patient from another organization', async () => {
      const otherContext = await createFullTestContext(db, { plan: 'professional' });
      const otherPatient = await createTestPatient(db, otherContext.organization.id);

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/patients/${otherPatient.id}`);

      expect(response.status).toBe(403);

      await db.delete(schema.patient).where(eq(schema.patient.id, otherPatient.id));
      await otherContext.cleanup();
    });
  });

  describe('PATCH /patients/:patientId - Update patient', () => {
    let updatePatientId: string;

    beforeAll(async () => {
      const testPatient = await createTestPatient(db, organizationId, {
        firstName: 'Update',
        lastName: 'Me',
      });
      updatePatientId = testPatient.id;
    });

    test('should update patient', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'PATCH', `/patients/${updatePatientId}`, {
        body: {
          firstName: 'Updated',
          city: 'Los Angeles',
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('firstName', 'Updated');
      expect(response.body).toHaveProperty('city', 'Los Angeles');
    });

    test('should return 404 for non-existent patient', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'PATCH', `/patients/${fakeId}`, {
        body: { firstName: 'Test' },
      });

      expect(response.status).toBe(404);
    });
  });

  describe('DELETE /patients/:patientId - Delete patient', () => {
    test('should archive patient, cancel only future visits, and support restore', async () => {
      const testPatient = await createTestPatient(db, organizationId, {
        firstName: 'Delete',
        lastName: 'Me',
      });
      const testDentist = await createTestDentist(db, organizationId);
      const testBranch = await createTestBranch(db, organizationId);
      const pastVisit = await createTestVisit(
        db,
        organizationId,
        testPatient.id,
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
        testPatient.id,
        testDentist.id,
        testBranch.id,
        {
          scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          status: 'scheduled',
        }
      );

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'DELETE', `/patients/${testPatient.id}`);

      expect(response.status).toBe(204);

      const getResponse = await testRoute(app, 'GET', `/patients/${testPatient.id}`);
      expect(getResponse.status).toBe(404);

      const [patientRecord, pastVisitRecord, futureVisitRecord] = await Promise.all([
        db.query.patient.findFirst({
          where: (p, { eq: eqOp }) => eqOp(p.id, testPatient.id),
          columns: { isActive: true },
        }),
        db.query.visit.findFirst({
          where: (v, { eq: eqOp }) => eqOp(v.id, pastVisit.id),
          columns: { id: true, status: true },
        }),
        db.query.visit.findFirst({
          where: (v, { eq: eqOp }) => eqOp(v.id, futureVisit.id),
          columns: { id: true, status: true },
        }),
      ]);

      expect(patientRecord?.isActive).toBe(false);
      expect(pastVisitRecord).toBeTruthy();
      expect(pastVisitRecord?.status).toBe('completed');
      expect(futureVisitRecord?.status).toBe('cancelled');

      const restoreResponse = await testRoute(app, 'POST', `/patients/${testPatient.id}/restore`);
      expect(restoreResponse.status).toBe(200);

      const restoredGetResponse = await testRoute(app, 'GET', `/patients/${testPatient.id}`);
      expect(restoredGetResponse.status).toBe(200);
    });

    test('should return 404 for non-existent patient', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'DELETE', `/patients/${fakeId}`);

      expect(response.status).toBe(404);
    });
  });

  describe('GET /patients/:patientId/tooth-history', () => {
    test('should return treatment metadata for tooth history entries', async () => {
      const patientRecord = await createTestPatient(db, organizationId, {
        firstName: 'History',
        lastName: 'Patient',
      });
      const dentistRecord = await createTestDentist(db, organizationId);
      const testBranch = await createTestBranch(db, organizationId);
      const treatmentRecord = await createTestTreatment(db, organizationId, {
        name: 'Canal Therapy',
        code: 'CANAL',
        color: '#2563EB',
        isActive: true,
      });
      const visitRecord = await createTestVisit(
        db,
        organizationId,
        patientRecord.id,
        dentistRecord.id,
        testBranch.id,
        { title: 'History Visit' }
      );

      await db.insert(schema.toothTreatment).values({
        visitId: visitRecord.id,
        toothNumber: 11,
        treatmentId: treatmentRecord.id,
        organizationId,
      });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute<{
        data: Array<{
          toothNumber: number;
          treatment: { id: string; color: string; isActive: boolean };
        }>;
      }>(app, 'GET', `/patients/${patientRecord.id}/tooth-history`);

      expect(response.status).toBe(200);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data[0]?.toothNumber).toBe(11);
      expect(response.body.data[0]?.treatment).toMatchObject({
        id: treatmentRecord.id,
        color: '#2563EB',
        isActive: true,
      });
    });
  });
});
