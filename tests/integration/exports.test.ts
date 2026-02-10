import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import { env } from '../../src/config/env';
import * as schema from '../../src/db/schema';
import { processNextExportJob } from '../../src/lib/exports/worker';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestBranch,
  createTestDentist,
  createTestInvoice,
  createTestPatient,
  createTestPayment,
  createTestUser,
  createTestVisit,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';
import path from 'node:path';

interface ExportJobResponse {
  id: string;
  entityType: 'payments' | 'invoices';
  format: 'csv' | 'xlsx';
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  rowCount: number;
  branchId: string | null;
}

interface ExportListResponse {
  data: ExportJobResponse[];
  meta: {
    total: number;
    page: number;
    limit: number;
  };
}

describe('Exports API', () => {
  let db: TestDatabase;
  let client: Sql;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;
  let branchAId: string;
  let branchBId: string;
  let unauthorizedUserId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;

    const context = await createFullTestContext(db, { plan: 'professional' });
    organizationId = context.organization.id;
    userId = context.user.id;
    cleanup = context.cleanup;

    const unauthorizedUser = await createTestUser(db, {
      email: `unauthorized-${Date.now()}@example.com`,
      name: 'Unauthorized User',
    });
    unauthorizedUserId = unauthorizedUser.id;

    const branchA = await createTestBranch(db, organizationId, {
      name: `Export Branch A ${Date.now()}`,
      code: `EXA-${Date.now()}`,
    });
    branchAId = branchA.id;

    const branchB = await createTestBranch(db, organizationId, {
      name: `Export Branch B ${Date.now()}`,
      code: `EXB-${Date.now()}`,
    });
    branchBId = branchB.id;

    const dentist = await createTestDentist(db, organizationId);
    const patient = await createTestPatient(db, organizationId);

    const visitA = await createTestVisit(db, organizationId, patient.id, dentist.id, branchAId, {
      title: 'Branch A Visit',
    });
    const visitB = await createTestVisit(db, organizationId, patient.id, dentist.id, branchBId, {
      title: 'Branch B Visit',
    });

    const invoiceA = await createTestInvoice(db, organizationId, patient.id, {
      title: 'Invoice Branch A',
      visitId: visitA.id,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const invoiceB = await createTestInvoice(db, organizationId, patient.id, {
      title: 'Invoice Branch B',
      visitId: visitB.id,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const invoiceUnassigned = await createTestInvoice(db, organizationId, patient.id, {
      title: 'Invoice Unassigned',
      visitId: null,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await createTestPayment(db, invoiceA.id, {
      amount: 12000,
      receivedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await createTestPayment(db, invoiceB.id, {
      amount: 15000,
      receivedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await createTestPayment(db, invoiceUnassigned.id, {
      amount: 9000,
      receivedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await createTestPayment(db, invoiceA.id, {
      amount: 5000,
      receivedAt: new Date('2020-01-01T00:00:00.000Z'),
      createdAt: new Date('2020-01-01T00:00:00.000Z'),
      updatedAt: new Date('2020-01-01T00:00:00.000Z'),
    });
  });

  afterAll(async () => {
    await rm(path.resolve(env.EXPORTS_DIR, organizationId), { recursive: true, force: true });
    await db.delete(schema.user).where(eq(schema.user.id, unauthorizedUserId));
    await cleanup();
    await client.end();
  });

  test(
    'should create and complete payments export with branch filter excluding unassigned',
    async () => {
      const app = createTestApp(db, { userId, organizationId });

      const createResponse = await testRoute<ExportJobResponse>(app, 'POST', '/exports', {
        body: {
          entityType: 'payments',
          format: 'csv',
          duration: 'all_time',
          branchId: branchAId,
        },
      });

      expect(createResponse.status).toBe(201);
      expect(createResponse.body.status).toBe('pending');

      const processed = await processNextExportJob(db);
      expect(processed).toBe(true);

      const getResponse = await testRoute<ExportJobResponse>(
        app,
        'GET',
        `/exports/${createResponse.body.id}`
      );
      expect(getResponse.status).toBe(200);
      expect(getResponse.body.status).toBe('completed');
      expect(getResponse.body.rowCount).toBe(2);

      const downloadResponse = await testRoute(
        app,
        'GET',
        `/exports/${createResponse.body.id}/download`
      );
      expect(downloadResponse.status).toBe(200);
      expect(downloadResponse.headers.get('content-type')).toContain('text/csv');
    },
    { timeout: 15000 }
  );

  test('should create and complete invoices export in xlsx format', async () => {
    const app = createTestApp(db, { userId, organizationId });

    const createResponse = await testRoute<ExportJobResponse>(app, 'POST', '/exports', {
      body: {
        entityType: 'invoices',
        format: 'xlsx',
        duration: 'all_time',
      },
    });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.status).toBe('pending');

    const processed = await processNextExportJob(db);
    expect(processed).toBe(true);

    const getResponse = await testRoute<ExportJobResponse>(
      app,
      'GET',
      `/exports/${createResponse.body.id}`
    );
    expect(getResponse.status).toBe(200);
    expect(getResponse.body.status).toBe('completed');
    expect(getResponse.body.rowCount).toBeGreaterThan(0);

    const downloadResponse = await testRoute(
      app,
      'GET',
      `/exports/${createResponse.body.id}/download`
    );
    expect(downloadResponse.status).toBe(200);
    expect(downloadResponse.headers.get('content-type')).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  });

  test(
    'should apply duration filter for payments exports',
    async () => {
      const app = createTestApp(db, { userId, organizationId });

      const createResponse = await testRoute<ExportJobResponse>(app, 'POST', '/exports', {
        body: {
          entityType: 'payments',
          format: 'csv',
          duration: 'last_day',
        },
      });

      expect(createResponse.status).toBe(201);

      const processed = await processNextExportJob(db);
      expect(processed).toBe(true);

      const getResponse = await testRoute<ExportJobResponse>(
        app,
        'GET',
        `/exports/${createResponse.body.id}`
      );
      expect(getResponse.status).toBe(200);
      expect(getResponse.body.status).toBe('completed');
      expect(getResponse.body.rowCount).toBe(3);
    },
    { timeout: 15000 }
  );

  test('should cancel pending export job', async () => {
    const app = createTestApp(db, { userId, organizationId });

    const createResponse = await testRoute<ExportJobResponse>(app, 'POST', '/exports', {
      body: {
        entityType: 'payments',
        format: 'csv',
        duration: 'all_time',
      },
    });

    expect(createResponse.status).toBe(201);

    const cancelResponse = await testRoute<ExportJobResponse>(
      app,
      'POST',
      `/exports/${createResponse.body.id}/cancel`
    );
    expect(cancelResponse.status).toBe(200);
    expect(cancelResponse.body.status).toBe('cancelled');
  });

  test('should list export jobs with status filter', async () => {
    const app = createTestApp(db, { userId, organizationId });

    const response = await testRoute<ExportListResponse>(app, 'GET', '/exports', {
      query: { page: '1', limit: '20', status: 'completed' },
    });

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.data)).toBe(true);
    expect(response.body.data.every((item) => item.status === 'completed')).toBe(true);
  });

  test('should deny export creation without permissions', async () => {
    const app = createTestApp(db, { userId: unauthorizedUserId, organizationId });

    const response = await testRoute(app, 'POST', '/exports', {
      body: {
        entityType: 'payments',
        format: 'csv',
        duration: 'all_time',
      },
    });

    expect(response.status).toBe(403);
  });
});
