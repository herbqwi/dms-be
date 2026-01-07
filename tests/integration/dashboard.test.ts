import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { Sql } from 'postgres';

import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestAppointment,
  createTestInvoice,
  createTestPatient,
  createTestTreatmentPlan,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

describe('Dashboard API', () => {
  let db: TestDatabase;
  let client: Sql;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;
  let dentistId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;

    const context = await createFullTestContext(db, {
      plan: 'professional',
      withDentist: true,
    });
    organizationId = context.organization.id;
    userId = context.user.id;
    dentistId = context.dentist!.id;
    cleanup = context.cleanup;
  });

  afterAll(async () => {
    await cleanup();
    await client.end();
  });

  describe('GET /dashboard/stats - KPI Statistics', () => {
    test('should return stats with no data', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/stats');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('newPatients');
      expect(response.body).toHaveProperty('outstandingInvoices');
      expect(response.body).toHaveProperty('activeTreatmentPlans');
    });

    test('should count new patients this week', async () => {
      await createTestPatient(db, organizationId);
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/stats');

      expect(response.status).toBe(200);
      const body = response.body as { newPatients: { count: number } };
      expect(body.newPatients.count).toBeGreaterThanOrEqual(1);
    });

    test('should count outstanding invoices for current dentist', async () => {
      const patient = await createTestPatient(db, organizationId);
      const treatmentPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        patient.id,
        dentistId
      );
      await createTestInvoice(db, organizationId, patient.id, {
        treatmentPlanId: treatmentPlan.id,
        totalAmount: 50000,
        paidAmount: 0,
        status: 'pending',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/stats');

      expect(response.status).toBe(200);
      const body = response.body as {
        outstandingInvoices: { total: number; count: number };
      };
      expect(body.outstandingInvoices.count).toBeGreaterThanOrEqual(1);
    });

    test('should count active treatment plans for current dentist', async () => {
      const patient = await createTestPatient(db, organizationId);
      await createTestTreatmentPlan(db, organizationId, patient.id, dentistId, {
        status: 'in_progress',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/stats');

      expect(response.status).toBe(200);
      const body = response.body as { activeTreatmentPlans: { count: number } };
      expect(body.activeTreatmentPlans.count).toBeGreaterThanOrEqual(1);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/dashboard/stats');

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'GET', '/dashboard/stats');

      expect(response.status).toBe(400);
    });
  });

  describe('GET /dashboard/popular-treatments - Popular Treatments', () => {
    beforeAll(async () => {
      const patient = await createTestPatient(db, organizationId);
      await createTestAppointment(db, organizationId, patient.id, dentistId, {
        title: 'Teeth Cleaning',
      });
      await createTestAppointment(db, organizationId, patient.id, dentistId, {
        title: 'Teeth Cleaning',
      });
      await createTestAppointment(db, organizationId, patient.id, dentistId, {
        title: 'Root Canal',
      });
    });

    test('should return popular treatments', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/popular-treatments');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
      const body = response.body as { data: Array<{ title: string; count: number }> };
      expect(Array.isArray(body.data)).toBe(true);
    });

    test('should sort by count descending', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/popular-treatments');

      expect(response.status).toBe(200);
      const body = response.body as { data: Array<{ title: string; count: number }> };
      if (body.data && body.data.length >= 2 && body.data[0] && body.data[1]) {
        expect(body.data[0].count).toBeGreaterThanOrEqual(body.data[1].count);
      }
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/dashboard/popular-treatments');

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'GET', '/dashboard/popular-treatments');

      expect(response.status).toBe(400);
    });
  });
});
