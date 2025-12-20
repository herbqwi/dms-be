import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { Sql } from 'postgres';

import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestAppointment,
  createTestBranch,
  createTestDentist,
  createTestInvoice,
  createTestPatient,
  createTestTreatmentPlan,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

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
  let orgAAppointmentId: string;
  let orgAInvoiceId: string;
  let orgATreatmentPlanId: string;

  let orgBPatientId: string;
  let orgBDentistId: string;
  let orgBBranchId: string;
  let orgBAppointmentId: string;
  let orgBInvoiceId: string;
  let orgBTreatmentPlanId: string;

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

    const orgAAppointment = await createTestAppointment(db, orgAId, orgAPatientId, orgADentistId);
    orgAAppointmentId = orgAAppointment.id;

    const orgAInvoice = await createTestInvoice(db, orgAId, orgAPatientId);
    orgAInvoiceId = orgAInvoice.id;

    const orgATreatmentPlan = await createTestTreatmentPlan(
      db,
      orgAId,
      orgAPatientId,
      orgADentistId
    );
    orgATreatmentPlanId = orgATreatmentPlan.id;

    const orgBPatient = await createTestPatient(db, orgBId);
    orgBPatientId = orgBPatient.id;

    const orgBDentist = await createTestDentist(db, orgBId);
    orgBDentistId = orgBDentist.id;

    const orgBBranch = await createTestBranch(db, orgBId);
    orgBBranchId = orgBBranch.id;

    const orgBAppointment = await createTestAppointment(db, orgBId, orgBPatientId, orgBDentistId);
    orgBAppointmentId = orgBAppointment.id;

    const orgBInvoice = await createTestInvoice(db, orgBId, orgBPatientId);
    orgBInvoiceId = orgBInvoice.id;

    const orgBTreatmentPlan = await createTestTreatmentPlan(
      db,
      orgBId,
      orgBPatientId,
      orgBDentistId
    );
    orgBTreatmentPlanId = orgBTreatmentPlan.id;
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
        { method: 'GET', path: '/appointments' },
        { method: 'POST', path: '/appointments' },
        { method: 'GET', path: '/invoices' },
        { method: 'POST', path: '/invoices' },
        { method: 'GET', path: '/treatment-plans' },
        { method: 'POST', path: '/treatment-plans' },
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
        { method: 'GET', path: '/appointments' },
        { method: 'GET', path: '/invoices' },
        { method: 'GET', path: '/treatment-plans' },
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

    describe('Appointments', () => {
      test('should return 403 when accessing appointment from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'GET', `/appointments/${orgBAppointmentId}`);
        expect(response.status).toBe(403);
      });

      test('should return 403 when updating appointment from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'PATCH', `/appointments/${orgBAppointmentId}`, {
          body: { status: 'cancelled' },
        });
        expect(response.status).toBe(403);
      });

      test('should return 403 when deleting appointment from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'DELETE', `/appointments/${orgBAppointmentId}`);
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

    describe('Treatment Plans', () => {
      test('should return 403 when accessing treatment plan from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'GET', `/treatment-plans/${orgBTreatmentPlanId}`);
        expect(response.status).toBe(403);
      });

      test('should return 403 when updating treatment plan from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'PATCH', `/treatment-plans/${orgBTreatmentPlanId}`, {
          body: { title: 'Hacked Plan' },
        });
        expect(response.status).toBe(403);
      });

      test('should return 403 when deleting treatment plan from another organization', async () => {
        const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

        const response = await testRoute(app, 'DELETE', `/treatment-plans/${orgBTreatmentPlanId}`);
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

      const appointmentResponse = await testRoute(app, 'GET', `/appointments/${orgAAppointmentId}`);
      expect(appointmentResponse.status).toBe(200);

      const invoiceResponse = await testRoute(app, 'GET', `/invoices/${orgAInvoiceId}`);
      expect(invoiceResponse.status).toBe(200);

      const treatmentPlanResponse = await testRoute(
        app,
        'GET',
        `/treatment-plans/${orgATreatmentPlanId}`
      );
      expect(treatmentPlanResponse.status).toBe(200);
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

    test('should only list appointments from own organization', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const response = await testRoute(app, 'GET', '/appointments');

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((a) => a.id === orgAAppointmentId)).toBe(true);
      expect(data.every((a) => a.id !== orgBAppointmentId)).toBe(true);
    });

    test('should only list invoices from own organization', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const response = await testRoute(app, 'GET', '/invoices');

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((i) => i.id === orgAInvoiceId)).toBe(true);
      expect(data.every((i) => i.id !== orgBInvoiceId)).toBe(true);
    });

    test('should only list treatment plans from own organization', async () => {
      const app = createTestApp(db, { userId: orgAUserId, organizationId: orgAId });

      const response = await testRoute(app, 'GET', '/treatment-plans');

      expect(response.status).toBe(200);
      const data = (response.body as { data: { id: string }[] }).data;
      expect(data.some((tp) => tp.id === orgATreatmentPlanId)).toBe(true);
      expect(data.every((tp) => tp.id !== orgBTreatmentPlanId)).toBe(true);
    });
  });
});
