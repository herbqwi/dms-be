import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestInvoice,
  createTestPatient,
  createTestPayment,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

describe('Treasury API', () => {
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

  describe('GET /treasury - Treasury Balance', () => {
    test('should return balance with no data', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/treasury');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('totalRevenue');
      expect(response.body).toHaveProperty('clinicRevenue');
      expect(response.body).toHaveProperty('dentistPayouts');
      expect(response.body).toHaveProperty('period');
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/treasury');

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'GET', '/treasury');

      expect(response.status).toBe(400);
    });
  });

  describe('GET /treasury/summary - Treasury Summary', () => {
    test('should return summary with no data', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/treasury/summary');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('totalRevenue');
      expect(response.body).toHaveProperty('clinicRevenue');
      expect(response.body).toHaveProperty('dentistPayouts');
      expect(response.body).toHaveProperty('byDentist');
      expect(response.body).toHaveProperty('recentTransactions');
      expect(Array.isArray((response.body as { byDentist: unknown[] }).byDentist)).toBe(true);
      expect(
        Array.isArray((response.body as { recentTransactions: unknown[] }).recentTransactions)
      ).toBe(true);
    });

    test('should return summary with payment data', async () => {
      const patient = await createTestPatient(db, organizationId);
      const invoice = await createTestInvoice(db, organizationId, patient.id, {
        totalAmount: 10000,
        paidAmount: 0,
        status: 'pending',
      });

      const payment = await createTestPayment(db, invoice.id, {
        amount: 10000,
        organizationId,
      });

      await db.insert(schema.paymentDistribution).values({
        paymentId: payment.id,
        dentistId,
        amount: 10000,
        commissionRate: 50,
        dentistShare: 5000,
        clinicShare: 5000,
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/treasury/summary');

      expect(response.status).toBe(200);
      const body = response.body as {
        totalRevenue: number;
        clinicRevenue: number;
        dentistPayouts: number;
        byDentist: Array<{
          dentistId: string;
          dentistName: string;
          commissionRate: number;
          totalEarnings: number;
          procedureCount: number;
        }>;
        recentTransactions: Array<{
          paymentId: string;
          invoiceId: string;
          invoiceNumber: string;
          patientName: string;
          totalAmount: number;
          clinicShare: number;
          dentistShare: number;
          receivedAt: string;
        }>;
      };

      expect(body.totalRevenue).toBeGreaterThanOrEqual(10000);
      expect(body.clinicRevenue).toBeGreaterThanOrEqual(5000);
      expect(body.dentistPayouts).toBeGreaterThanOrEqual(5000);
      expect(typeof body.totalRevenue).toBe('number');
      expect(Number.isInteger(body.totalRevenue)).toBe(true);
    });

    test('should return correct types for all fields', async () => {
      const patient = await createTestPatient(db, organizationId);
      const invoice = await createTestInvoice(db, organizationId, patient.id, {
        totalAmount: 5000,
        paidAmount: 0,
        status: 'pending',
      });

      const payment = await createTestPayment(db, invoice.id, {
        amount: 5000,
        organizationId,
      });

      await db.insert(schema.paymentDistribution).values({
        paymentId: payment.id,
        dentistId,
        amount: 5000,
        commissionRate: 40,
        dentistShare: 2000,
        clinicShare: 3000,
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/treasury/summary');

      expect(response.status).toBe(200);
      const body = response.body as {
        totalRevenue: number;
        clinicRevenue: number;
        dentistPayouts: number;
        byDentist: Array<{
          dentistId: string;
          dentistName: string;
          commissionRate: number;
          totalEarnings: number;
          procedureCount: number;
        }>;
        recentTransactions: Array<{
          paymentId: string;
          invoiceId: string;
          invoiceNumber: string;
          patientName: string;
          totalAmount: number;
          clinicShare: number;
          dentistShare: number;
          receivedAt: string;
        }>;
      };

      expect(typeof body.totalRevenue).toBe('number');
      expect(typeof body.clinicRevenue).toBe('number');
      expect(typeof body.dentistPayouts).toBe('number');

      if (body.byDentist.length > 0) {
        const dentist = body.byDentist[0]!;
        expect(typeof dentist.dentistId).toBe('string');
        expect(typeof dentist.dentistName).toBe('string');
        expect(typeof dentist.commissionRate).toBe('number');
        expect(typeof dentist.totalEarnings).toBe('number');
        expect(typeof dentist.procedureCount).toBe('number');
      }

      if (body.recentTransactions.length > 0) {
        const transaction = body.recentTransactions[0]!;
        expect(typeof transaction.paymentId).toBe('string');
        expect(typeof transaction.invoiceId).toBe('string');
        expect(typeof transaction.invoiceNumber).toBe('string');
        expect(typeof transaction.patientName).toBe('string');
        expect(typeof transaction.totalAmount).toBe('number');
        expect(typeof transaction.clinicShare).toBe('number');
        expect(typeof transaction.dentistShare).toBe('number');
        expect(typeof transaction.receivedAt).toBe('string');
      }
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/treasury/summary');

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'GET', '/treasury/summary');

      expect(response.status).toBe(400);
    });
  });
});
