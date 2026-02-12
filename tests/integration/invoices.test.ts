import { eq } from 'drizzle-orm';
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
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

describe('Invoices API', () => {
  let db: TestDatabase;
  let client: Sql;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;
  let testPatientId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;

    const context = await createFullTestContext(db, { plan: 'professional' });
    organizationId = context.organization.id;
    userId = context.user.id;
    cleanup = context.cleanup;

    const testPatient = await createTestPatient(db, organizationId);
    testPatientId = testPatient.id;
  });

  afterAll(async () => {
    await cleanup();
    await client.end();
  });

  describe('POST /invoices - Create invoice', () => {
    test('should create invoice with valid data', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', '/invoices', {
        body: {
          patientId: testPatientId,
          title: 'Dental Cleaning',
          totalAmount: 15000,
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          notes: 'Regular dental cleaning service',
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('invoiceNumber');
      expect(response.body).toHaveProperty('title', 'Dental Cleaning');
      expect(response.body).toHaveProperty('totalAmount', 15000);
      expect(response.body).toHaveProperty('paidAmount', 0);
      expect(response.body).toHaveProperty('status', 'draft');
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'POST', '/invoices', {
        body: {
          patientId: testPatientId,
          title: 'Test Invoice',
          totalAmount: 10000,
        },
      });

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'POST', '/invoices', {
        body: {
          patientId: testPatientId,
          title: 'Test Invoice',
          totalAmount: 10000,
        },
      });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /invoices - List invoices', () => {
    beforeAll(async () => {
      await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Invoice A',
        status: 'pending',
      });
      await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Invoice B',
        status: 'paid',
      });
    });

    test('should list invoices with pagination', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/invoices', {
        query: { page: '1', limit: '10' },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('meta');
      expect(Array.isArray((response.body as { data: unknown[] }).data)).toBe(true);
    });

    test('should filter invoices by status', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/invoices', {
        query: { status: 'pending' },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { status: string }[] }).data;
      expect(data.every((i) => i.status === 'pending')).toBe(true);
    });

    test('should filter invoices by patient', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/invoices', {
        query: { patientId: testPatientId },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { patientId: string }[] }).data;
      expect(data.every((i) => i.patientId === testPatientId)).toBe(true);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/invoices');

      expect(response.status).toBe(401);
    });
  });

  describe('GET /invoices/:invoiceId - Get invoice', () => {
    let testInvoiceId: string;

    beforeAll(async () => {
      const testInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Get Test Invoice',
      });
      testInvoiceId = testInvoice.id;
    });

    test('should get invoice by id with payments', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/invoices/${testInvoiceId}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id', testInvoiceId);
      expect(response.body).toHaveProperty('title', 'Get Test Invoice');
    });

    test('should return 404 for non-existent invoice', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'GET', `/invoices/${fakeId}`);

      expect(response.status).toBe(404);
    });

    test('should return 403 for invoice from another organization', async () => {
      const otherContext = await createFullTestContext(db, { plan: 'professional' });
      const otherPatient = await createTestPatient(db, otherContext.organization.id);
      const otherInvoice = await createTestInvoice(
        db,
        otherContext.organization.id,
        otherPatient.id
      );

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/invoices/${otherInvoice.id}`);

      expect(response.status).toBe(403);

      await db.delete(schema.invoice).where(eq(schema.invoice.id, otherInvoice.id));
      await db.delete(schema.patient).where(eq(schema.patient.id, otherPatient.id));
      await otherContext.cleanup();
    });
  });

  describe('PATCH /invoices/:invoiceId - Update invoice', () => {
    let updateInvoiceId: string;

    beforeAll(async () => {
      const testInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Update Test Invoice',
        status: 'draft',
      });
      updateInvoiceId = testInvoice.id;
    });

    test('should update draft invoice', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'PATCH', `/invoices/${updateInvoiceId}`, {
        body: {
          title: 'Updated Invoice Title',
          notes: 'Updated notes',
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('title', 'Updated Invoice Title');
      expect(response.body).toHaveProperty('notes', 'Updated notes');
    });

    test('should return 404 for non-existent invoice', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'PATCH', `/invoices/${fakeId}`, {
        body: { title: 'Test' },
      });

      expect(response.status).toBe(404);
    });
  });

  describe('POST /invoices/:invoiceId/issue - Issue invoice', () => {
    test('should issue draft invoice', async () => {
      const draftInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Draft to Issue',
        status: 'draft',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${draftInvoice.id}/issue`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('status', 'pending');
    });

    test('should return 400 when issuing already issued invoice', async () => {
      const issuedInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Already Issued',
        status: 'pending',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${issuedInvoice.id}/issue`);

      expect(response.status).toBe(400);
    });

    test('should return 404 for non-existent invoice', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'POST', `/invoices/${fakeId}/issue`);

      expect(response.status).toBe(404);
    });
  });

  describe('POST /invoices/:invoiceId/cancel - Cancel invoice', () => {
    test('should cancel invoice', async () => {
      const invoiceToCancel = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'To Cancel',
        status: 'pending',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${invoiceToCancel.id}/cancel`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('status', 'cancelled');
    });

    test('should return 400 when cancelling paid invoice', async () => {
      const paidInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Paid Invoice',
        status: 'paid',
        totalAmount: 10000,
      });
      await createTestPayment(db, paidInvoice.id, { amount: 10000 });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${paidInvoice.id}/cancel`);

      expect(response.status).toBe(400);
    });

    test('should return 404 for non-existent invoice', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'POST', `/invoices/${fakeId}/cancel`);

      expect(response.status).toBe(404);
    });
  });

  describe('POST /invoices/:invoiceId/payments - Add payment', () => {
    let paymentInvoiceId: string;

    beforeAll(async () => {
      const testInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Payment Test Invoice',
        totalAmount: 50000,
        status: 'pending',
      });
      paymentInvoiceId = testInvoice.id;
    });

    test('should add payment to invoice', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${paymentInvoiceId}/payments`, {
        body: {
          amount: 20000,
          paymentMethod: 'credit_card',
          reference: 'TXN-12345',
          notes: 'Partial payment',
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('amount', 20000);
      expect(response.body).toHaveProperty('paymentMethod', 'credit_card');
    });

    test('should return 400 when payment exceeds balance', async () => {
      const smallInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Small Invoice',
        totalAmount: 10000,
        status: 'partial',
      });
      await createTestPayment(db, smallInvoice.id, { amount: 8000 });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${smallInvoice.id}/payments`, {
        body: {
          amount: 5000,
          paymentMethod: 'cash',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 when adding payment to cancelled invoice', async () => {
      const cancelledInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Cancelled Invoice',
        totalAmount: 10000,
        status: 'cancelled',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${cancelledInvoice.id}/payments`, {
        body: {
          amount: 5000,
          paymentMethod: 'cash',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should return 400 when adding payment to draft invoice', async () => {
      const draftInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Draft Invoice',
        totalAmount: 10000,
        status: 'draft',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${draftInvoice.id}/payments`, {
        body: {
          amount: 5000,
          paymentMethod: 'cash',
        },
      });

      expect(response.status).toBe(400);
    });

    test('should auto-update invoice status to paid when fully paid', async () => {
      const testInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Auto Paid Invoice',
        totalAmount: 10000,
        status: 'pending',
      });

      const app = createTestApp(db, { userId, organizationId });

      await testRoute(app, 'POST', `/invoices/${testInvoice.id}/payments`, {
        body: {
          amount: 10000,
          paymentMethod: 'cash',
        },
      });

      const getResponse = await testRoute(app, 'GET', `/invoices/${testInvoice.id}`);
      expect(getResponse.status).toBe(200);
      expect((getResponse.body as { status: string }).status).toBe('paid');
    });

    test(
      'should auto-update invoice status to partial on partial payment',
      async () => {
        const testInvoice = await createTestInvoice(db, organizationId, testPatientId, {
          title: 'Partial Invoice',
          totalAmount: 20000,
          status: 'pending',
        });

        const app = createTestApp(db, { userId, organizationId });

        await testRoute(app, 'POST', `/invoices/${testInvoice.id}/payments`, {
          body: {
            amount: 5000,
            paymentMethod: 'cash',
          },
        });

        const getResponse = await testRoute(app, 'GET', `/invoices/${testInvoice.id}`);
        expect(getResponse.status).toBe(200);
        expect((getResponse.body as { status: string }).status).toBe('partial');
      },
      { timeout: 15000 }
    );

    test('should return 404 for non-existent invoice', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'POST', `/invoices/${fakeId}/payments`, {
        body: {
          amount: 1000,
          paymentMethod: 'cash',
        },
      });

      expect(response.status).toBe(404);
    });
  });

  describe('Invoice Status Transitions', () => {
    test('should not allow cancelling invoice with payments', async () => {
      const testInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Invoice With Payment',
        totalAmount: 20000,
        status: 'partial',
      });

      await createTestPayment(db, testInvoice.id, { amount: 5000 });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', `/invoices/${testInvoice.id}/cancel`);

      expect(response.status).toBe(400);
    });
  });

  describe('DELETE /invoices/:invoiceId/payments/:paymentId - Delete payment', () => {
    test('should delete payment', async () => {
      const testInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'Delete Payment Invoice',
        totalAmount: 30000,
        status: 'partial',
      });

      const testPayment = await createTestPayment(db, testInvoice.id, {
        amount: 10000,
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(
        app,
        'DELETE',
        `/invoices/${testInvoice.id}/payments/${testPayment.id}`
      );

      expect(response.status).toBe(204);
    });

    test('should return 404 for non-existent payment', async () => {
      const testInvoice = await createTestInvoice(db, organizationId, testPatientId, {
        title: 'No Payment Invoice',
      });

      const app = createTestApp(db, { userId, organizationId });
      const fakePaymentId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(
        app,
        'DELETE',
        `/invoices/${testInvoice.id}/payments/${fakePaymentId}`
      );

      expect(response.status).toBe(404);
    });
  });
});
