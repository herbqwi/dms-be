import type { Sql } from 'postgres';

import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestBranch,
  createTestDentist,
  createTestInvoice,
  createTestPatient,
  createTestVisit,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

describe('Access Control', () => {
  let db: TestDatabase;
  let client: Sql;

  let orgACleanup: () => Promise<void>;
  let orgAId: string;
  let orgAUserId: string;

  let orgBCleanup: () => Promise<void>;
  let orgBId: string;

  let orgAPatientId: string;
  let orgADentistId: string;
  let orgABranchId: string;
  let orgAVisitId: string;
  let orgAInvoiceId: string;

  let orgBPatientId: string;
  let orgBDentistId: string;
  let orgBBranchId: string;
  let orgBVisitId: string;
  let orgBInvoiceId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;

    const contextA = await createFullTestContext(db, { plan: 'professional' });
    orgAId = contextA.organization.id;
    orgAUserId = contextA.user.id;
    orgACleanup = contextA.cleanup;

    const contextB = await createFullTestContext(db, { plan: 'professional' });
    orgBId = contextB.organization.id;
    orgBCleanup = contextB.cleanup;

    const orgAPatient = await createTestPatient(db, orgAId);
    orgAPatientId = orgAPatient.id;

    const orgADentist = await createTestDentist(db, orgAId);
    orgADentistId = orgADentist.id;

    const orgABranch = await createTestBranch(db, orgAId);
    orgABranchId = orgABranch.id;

    const orgAVisit = await createTestVisit(db, orgAId, orgAPatientId, orgADentistId, orgABranchId);
    orgAVisitId = orgAVisit.id;

    const orgAInvoice = await createTestInvoice(db, orgAId, orgAPatientId);
    orgAInvoiceId = orgAInvoice.id;

    const orgBPatient = await createTestPatient(db, orgBId);
    orgBPatientId = orgBPatient.id;

    const orgBDentist = await createTestDentist(db, orgBId);
    orgBDentistId = orgBDentist.id;

    const orgBBranch = await createTestBranch(db, orgBId);
    orgBBranchId = orgBBranch.id;

    const orgBVisit = await createTestVisit(db, orgBId, orgBPatientId, orgBDentistId, orgBBranchId);
    orgBVisitId = orgBVisit.id;

    const orgBInvoice = await createTestInvoice(db, orgBId, orgBPatientId);
    orgBInvoiceId = orgBInvoice.id;
  });

  afterAll(async () => {
    await orgACleanup();
    await orgBCleanup();
    await client.end();
  });

  describe('Unauthorized Access (401)', () => {
    test('should return 401 for all endpoints without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const endpoints = [
        { method: 'GET', path: '/patients' },
        { method: 'POST', path: '/patients' },
        { method: 'GET', path: '/dentists' },
        { method: 'POST', path: '/dentists' },
        { method: 'GET', path: '/branches' },
        { method: 'POST', path: '/branches' },
        { method: 'GET', path: '/visits' },
        { method: 'POST', path: '/visits' },
        { method: 'GET', path: '/invoices' },
        { method: 'POST', path: '/invoices' },
      ];

      for (const endpoint of endpoints) {
        const response = await testRoute(app, endpoint.method, endpoint.path, {
          body: endpoint.method === 'POST' ? {} : undefined,
        });
        expect(response.status).toBe(401);
      }
    });
  });

  describe('No Active Organization (400)', () => {
    test('should return 400 when no active organization is set', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: null });

      const endpoints = [
        { method: 'GET', path: '/patients' },
        { method: 'POST', path: '/patients', body: { firstName: 'Test', lastName: 'User' } },
        { method: 'GET', path: '/dentists' },
        { method: 'GET', path: '/branches' },
        { method: 'GET', path: '/visits' },
        { method: 'GET', path: '/invoices' },
      ];

      for (const endpoint of endpoints) {
        const response = await testRoute(app, endpoint.method, endpoint.path, {
          body: endpoint.body,
        });
        expect(response.status).toBe(400);
        expect((response.body as { error?: { message?: string } }).error).toHaveProperty('message');
      }
    });
  });

  describe('Cross-Organization Access (403)', () => {
    describe('Patients', () => {
      test('should return 403 when accessing patient from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'GET', `/patients/${orgBPatientId}`);
        expect(response.status).toBe(403);
      });

      test('should return 403 when updating patient from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'PATCH', `/patients/${orgBPatientId}`, {
          body: { firstName: 'Hacked' },
        });
        expect(response.status).toBe(403);
      });

      test('should return 403 when deleting patient from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'DELETE', `/patients/${orgBPatientId}`);
        expect(response.status).toBe(403);
      });
    });

    describe('Dentists', () => {
      test('should return 403 when accessing dentist from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'GET', `/dentists/${orgBDentistId}`);
        expect(response.status).toBe(403);
      });

      test('should return 403 when updating dentist from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'PATCH', `/dentists/${orgBDentistId}`, {
          body: { specialization: 'Hacked' },
        });
        expect(response.status).toBe(403);
      });

      test('should return 403 when deleting dentist from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'DELETE', `/dentists/${orgBDentistId}`);
        expect(response.status).toBe(403);
      });
    });

    describe('Branches', () => {
      test('should return 403 when accessing branch from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'GET', `/branches/${orgBBranchId}`);
        expect(response.status).toBe(403);
      });

      test('should return 403 when updating branch from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'PATCH', `/branches/${orgBBranchId}`, {
          body: { name: 'Hacked Branch' },
        });
        expect(response.status).toBe(403);
      });

      test('should return 403 when deleting branch from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'DELETE', `/branches/${orgBBranchId}`);
        expect(response.status).toBe(403);
      });
    });

    describe('Visits', () => {
      test('should return 403 when accessing visit from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'GET', `/visits/${orgBVisitId}`);
        expect(response.status).toBe(403);
      });

      test('should return 403 when updating visit from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'PATCH', `/visits/${orgBVisitId}`, {
          body: { status: 'cancelled' },
        });
        expect(response.status).toBe(403);
      });

      test('should return 403 when deleting visit from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'DELETE', `/visits/${orgBVisitId}`);
        expect(response.status).toBe(403);
      });
    });

    describe('Invoices', () => {
      test('should return 403 when accessing invoice from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'GET', `/invoices/${orgBInvoiceId}`);
        expect(response.status).toBe(403);
      });

      test('should return 403 when updating invoice from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'PATCH', `/invoices/${orgBInvoiceId}`, {
          body: { title: 'Hacked Invoice' },
        });
        expect(response.status).toBe(403);
      });
    });
  });

  describe('Own Organization Access (200)', () => {
    test('should allow access to own organization resources', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const patientResponse = await testRoute(app, 'GET', `/patients/${orgAPatientId}`);
      expect(patientResponse.status).toBe(200);

      const dentistResponse = await testRoute(app, 'GET', `/dentists/${orgADentistId}`);
      expect(dentistResponse.status).toBe(200);

      const branchResponse = await testRoute(app, 'GET', `/branches/${orgABranchId}`);
      expect(branchResponse.status).toBe(200);

      const visitResponse = await testRoute(app, 'GET', `/visits/${orgAVisitId}`);
      expect(visitResponse.status).toBe(200);

      const invoiceResponse = await testRoute(app, 'GET', `/invoices/${orgAInvoiceId}`);
      expect(invoiceResponse.status).toBe(200);
    });
  });

  describe('List Isolation', () => {
    test('should only list patients from own organization', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const response = await testRoute(app, 'GET', '/patients');

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((p) => p.id === orgAPatientId)).toBe(true);
      expect(data.every((p) => p.id !== orgBPatientId)).toBe(true);
    });

    test('should only list dentists from own organization', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const response = await testRoute(app, 'GET', '/dentists');

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((d) => d.id === orgADentistId)).toBe(true);
      expect(data.every((d) => d.id !== orgBDentistId)).toBe(true);
    });

    test('should only list branches from own organization', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const response = await testRoute(app, 'GET', '/branches');

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((b) => b.id === orgABranchId)).toBe(true);
      expect(data.every((b) => b.id !== orgBBranchId)).toBe(true);
    });

    test('should only list visits from own organization', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const response = await testRoute(app, 'GET', '/visits', {
        query: { patientId: orgAPatientId },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((v) => v.id === orgAVisitId)).toBe(true);
      expect(data.every((v) => v.id !== orgBVisitId)).toBe(true);
    });

    test('should only list invoices from own organization', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const response = await testRoute(app, 'GET', '/invoices');

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((i) => i.id === orgAInvoiceId)).toBe(true);
      expect(data.every((i) => i.id !== orgBInvoiceId)).toBe(true);
    });
  });
});
