import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import { invoice as invoiceTable } from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestAppointment,
  createTestInvoice,
  createTestPatient,
  createTestPayment,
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
      expect(response.body).toHaveProperty('revenue');
      expect(response.body).toHaveProperty('outstandingInvoices');
      expect(response.body).toHaveProperty('activeTreatmentPlans');
    });

    test('should return revenue for current dentist payments', async () => {
      const patient = await createTestPatient(db, organizationId);
      const treatmentPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        patient.id,
        dentistId
      );
      const invoice = await createTestInvoice(db, organizationId, patient.id, {
        treatmentPlanId: treatmentPlan.id,
        totalAmount: 7500,
        paidAmount: 0,
        status: 'pending',
      });
      await createTestPayment(db, invoice.id, {
        amount: 7500,
        organizationId,
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/stats');

      expect(response.status).toBe(200);
      const body = response.body as { revenue: { total: number; paymentsCount: number } };
      expect(body.revenue.total).toBeGreaterThanOrEqual(7500);
      expect(body.revenue.paymentsCount).toBeGreaterThanOrEqual(1);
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

  describe('GET /dashboard/sales-stats - Sales Statistics', () => {
    test('should return zero stats when no payments exist', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/sales-stats');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('totalSales');
      expect(response.body).toHaveProperty('totalPayments');
      expect(response.body).toHaveProperty('totalUnpaid');
      expect(response.body).toHaveProperty('period');
    });

    test('should correctly calculate payment amounts in agorot', async () => {
      const patient = await createTestPatient(db, organizationId);
      const treatmentPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        patient.id,
        dentistId
      );
      const invoice = await createTestInvoice(db, organizationId, patient.id, {
        treatmentPlanId: treatmentPlan.id,
        totalAmount: 5500,
        paidAmount: 0,
        status: 'pending',
      });

      await createTestPayment(db, invoice.id, {
        amount: 5500,
        organizationId,
      });

      await db
        .update(invoiceTable)
        .set({ paidAmount: 5500, status: 'paid' })
        .where(eq(invoiceTable.id, invoice.id));

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/sales-stats');

      expect(response.status).toBe(200);
      const body = response.body as {
        totalSales: number;
        totalPayments: number;
        totalUnpaid: number;
      };
      expect(body.totalSales).toBeGreaterThanOrEqual(5500);
      expect(body.totalPayments).toBeGreaterThanOrEqual(1);
      expect(typeof body.totalSales).toBe('number');
      expect(Number.isInteger(body.totalSales)).toBe(true);
    });

    test('should correctly sum multiple payments', async () => {
      const patient = await createTestPatient(db, organizationId);
      const treatmentPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        patient.id,
        dentistId
      );
      const invoice = await createTestInvoice(db, organizationId, patient.id, {
        treatmentPlanId: treatmentPlan.id,
        totalAmount: 10000,
        paidAmount: 0,
        status: 'pending',
      });

      await createTestPayment(db, invoice.id, {
        amount: 3000,
        organizationId,
      });
      await createTestPayment(db, invoice.id, {
        amount: 2000,
        organizationId,
      });

      await db
        .update(invoiceTable)
        .set({ paidAmount: 5000, status: 'partial' })
        .where(eq(invoiceTable.id, invoice.id));

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/sales-stats');

      expect(response.status).toBe(200);
      const body = response.body as {
        totalSales: number;
        totalPayments: number;
        totalUnpaid: number;
      };
      expect(body.totalPayments).toBeGreaterThanOrEqual(2);
      expect(typeof body.totalUnpaid).toBe('number');
      expect(Number.isInteger(body.totalUnpaid)).toBe(true);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/dashboard/sales-stats');

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'GET', '/dashboard/sales-stats');

      expect(response.status).toBe(400);
    });
  });

  describe('GET /dashboard/cash-flow - Cash Flow Statistics', () => {
    test('should return cash flow data for weekly period', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/cash-flow', {
        query: { period: 'weekly' },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('total');
      const body = response.body as {
        data: Array<{
          periodStart: string;
          periodEnd: string;
          label: string;
          amount: number;
        }>;
        total: number;
      };
      expect(Array.isArray(body.data)).toBe(true);
      expect(body.data.length).toBe(12);
      expect(typeof body.total).toBe('number');
      expect(Number.isInteger(body.total)).toBe(true);
    });

    test('should return cash flow data for monthly period', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/cash-flow', {
        query: { period: 'monthly' },
      });

      expect(response.status).toBe(200);
      const body = response.body as {
        data: Array<{ amount: number }>;
        total: number;
      };
      expect(body.data.length).toBe(12);
      for (const period of body.data) {
        expect(typeof period.amount).toBe('number');
        expect(Number.isInteger(period.amount)).toBe(true);
      }
    });

    test('should correctly aggregate payment amounts', async () => {
      const patient = await createTestPatient(db, organizationId);
      const invoice = await createTestInvoice(db, organizationId, patient.id, {
        totalAmount: 7500,
        paidAmount: 0,
        status: 'pending',
      });

      await createTestPayment(db, invoice.id, {
        amount: 7500,
        organizationId,
        receivedAt: new Date(),
      });

      await db
        .update(invoiceTable)
        .set({ paidAmount: 7500, status: 'paid' })
        .where(eq(invoiceTable.id, invoice.id));

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/dashboard/cash-flow', {
        query: { period: 'weekly' },
      });

      expect(response.status).toBe(200);
      const body = response.body as { total: number };
      expect(body.total).toBeGreaterThanOrEqual(7500);
      expect(Number.isInteger(body.total)).toBe(true);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/dashboard/cash-flow');

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'GET', '/dashboard/cash-flow');

      expect(response.status).toBe(400);
    });
  });
});
