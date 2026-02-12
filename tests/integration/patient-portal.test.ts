import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestPatient,
  createTestUser,
  createTestVisit,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

describe('Patient Portal API', () => {
  let db: TestDatabase;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;
  let patientUserId: string;
  let patientUser: schema.User;
  let testPatient: schema.Patient;
  let branchId: string;
  let dentistId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    const context = await createFullTestContext(db, {
      plan: 'professional',
      withBranch: true,
      withDentist: true,
    });
    organizationId = context.organization.id;
    userId = context.user.id;
    branchId = context.branch?.id;
    dentistId = context.dentist?.id;
    cleanup = context.cleanup;

    patientUser = await createTestUser(db, {
      name: 'Patient User',
      email: `patient-portal-${Date.now()}@example.com`,
    });
    patientUserId = patientUser.id;

    testPatient = await createTestPatient(db, organizationId);
  });

  afterAll(async () => {
    const cleanupDb = createTestDb();
    try {
      await cleanupDb.db
        .delete(schema.session)
        .where(require('drizzle-orm').eq(schema.session.userId, patientUserId));
      await cleanupDb.db
        .delete(schema.account)
        .where(require('drizzle-orm').eq(schema.account.userId, patientUserId));
      await cleanupDb.db
        .delete(schema.user)
        .where(require('drizzle-orm').eq(schema.user.id, patientUserId));
    } catch {
      void 0;
    } finally {
      await cleanupDb.client.end();
    }
    await cleanup();
  });

  describe('POST /patient-portal/link', () => {
    test('should link patient by code', async () => {
      const linkPatient = await createTestPatient(db, organizationId);
      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute(app, 'POST', '/patient-portal/link', {
        body: { code: linkPatient.linkCode },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('patientId', linkPatient.id);
      expect(response.body).toHaveProperty('organizationId', organizationId);
      expect(response.body).toHaveProperty('clinicName');
    });

    test('should link patient by token', async () => {
      const linkPatient = await createTestPatient(db, organizationId);
      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute(app, 'POST', '/patient-portal/link', {
        body: { token: linkPatient.linkToken },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('patientId', linkPatient.id);
    });

    test('should succeed idempotently for same user', async () => {
      const linkPatient = await createTestPatient(db, organizationId, {
        userId: patientUserId,
      });
      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute(app, 'POST', '/patient-portal/link', {
        body: { code: linkPatient.linkCode },
      });

      expect(response.status).toBe(200);
    });

    test('should return 409 when patient is linked to different user', async () => {
      const otherUser = await createTestUser(db, {
        name: 'Other User',
        email: `other-${Date.now()}@example.com`,
      });
      const linkPatient = await createTestPatient(db, organizationId, {
        userId: otherUser.id,
      });
      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute(app, 'POST', '/patient-portal/link', {
        body: { code: linkPatient.linkCode },
      });

      expect(response.status).toBe(409);

      const cleanupDb = createTestDb();
      try {
        await cleanupDb.db
          .delete(schema.user)
          .where(require('drizzle-orm').eq(schema.user.id, otherUser.id));
      } finally {
        await cleanupDb.client.end();
      }
    });

    test('should return 404 for invalid code', async () => {
      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute(app, 'POST', '/patient-portal/link', {
        body: { code: 'ZZZZZZZZ' },
      });

      expect(response.status).toBe(404);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'POST', '/patient-portal/link', {
        body: { code: 'ABCD1234' },
      });

      expect(response.status).toBe(401);
    });
  });

  describe('GET /patient-portal/visits', () => {
    test('should return visits across organizations', async () => {
      const linkedPatient = await createTestPatient(db, organizationId, {
        userId: patientUserId,
      });
      await createTestVisit(db, organizationId, linkedPatient.id, dentistId, branchId, {
        title: 'Portal Visit Test',
      });

      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute<{ data: unknown[]; meta: { total: number } }>(
        app,
        'GET',
        '/patient-portal/visits'
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toBeInstanceOf(Array);
      expect(response.body.meta.total).toBeGreaterThanOrEqual(1);
    });

    test('should return empty list for user with no linked patients', async () => {
      const freshUser = await createTestUser(db, {
        name: 'No Link User',
        email: `nolink-${Date.now()}@example.com`,
      });
      const app = createTestApp(db, { userId: freshUser.id });

      const response = await testRoute<{ data: unknown[]; meta: { total: number } }>(
        app,
        'GET',
        '/patient-portal/visits'
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toHaveLength(0);
      expect(response.body.meta.total).toBe(0);

      const cleanupDb = createTestDb();
      try {
        await cleanupDb.db
          .delete(schema.user)
          .where(require('drizzle-orm').eq(schema.user.id, freshUser.id));
      } finally {
        await cleanupDb.client.end();
      }
    });
  });

  describe('GET /patient-portal/clinics', () => {
    test('should return linked clinics', async () => {
      await createTestPatient(db, organizationId, {
        userId: patientUserId,
      });
      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute<{ data: Array<{ id: string; name: string }> }>(
        app,
        'GET',
        '/patient-portal/clinics'
      );

      expect(response.status).toBe(200);
      expect(response.body.data).toBeInstanceOf(Array);
      expect(response.body.data.length).toBeGreaterThanOrEqual(1);
      expect(response.body.data[0]).toHaveProperty('name');
      expect(response.body.data[0]).toHaveProperty('branches');
    });
  });

  describe('GET /patient-portal/profile', () => {
    test('should return user profile with linked patients', async () => {
      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute<{
        userId: string;
        name: string;
        linkedPatients: unknown[];
      }>(app, 'GET', '/patient-portal/profile');

      expect(response.status).toBe(200);
      expect(response.body.userId).toBe(patientUserId);
      expect(response.body).toHaveProperty('name');
      expect(response.body).toHaveProperty('linkedPatients');
      expect(response.body.linkedPatients).toBeInstanceOf(Array);
    });
  });

  describe('POST /patients/{patientId}/regenerate-link', () => {
    test('should regenerate link code and token', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const oldCode = testPatient.linkCode;
      const oldToken = testPatient.linkToken;

      const response = await testRoute<{ linkCode: string; linkToken: string }>(
        app,
        'POST',
        `/patients/${testPatient.id}/regenerate-link`
      );

      expect(response.status).toBe(200);
      expect(response.body.linkCode).toBeTruthy();
      expect(response.body.linkToken).toBeTruthy();
      expect(response.body.linkCode).not.toBe(oldCode);
      expect(response.body.linkToken).not.toBe(oldToken);
    });

    test('should invalidate old code after regeneration', async () => {
      const regenPatient = await createTestPatient(db, organizationId);
      const oldCode = regenPatient.linkCode;

      const ownerApp = createTestApp(db, { userId, organizationId });
      const regenResponse = await testRoute<{ linkCode: string; linkToken: string }>(
        ownerApp,
        'POST',
        `/patients/${regenPatient.id}/regenerate-link`
      );

      expect(regenResponse.status).toBe(200);
      const newCode = regenResponse.body.linkCode;

      const patientApp = createTestApp(db, { userId: patientUserId });

      const oldCodeResponse = await testRoute(patientApp, 'POST', '/patient-portal/link', {
        body: { code: oldCode },
      });
      expect(oldCodeResponse.status).toBe(404);

      const newCodeResponse = await testRoute(patientApp, 'POST', '/patient-portal/link', {
        body: { code: newCode },
      });
      expect(newCodeResponse.status).toBe(200);
    });
  });

  describe('Patient role exclusion', () => {
    test('should exclude patient members from staff list', async () => {
      await db
        .insert(schema.member)
        .values({
          id: `patient-member-${Date.now()}`,
          userId: patientUserId,
          organizationId,
          role: 'patient',
        })
        .onConflictDoNothing();

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute<{
        members: Array<{ role: string; userId: string }>;
      }>(app, 'GET', '/organizations/staff');

      expect(response.status).toBe(200);
      const patientMembers = response.body.members?.filter((m) => m.role === 'patient');
      expect(patientMembers ?? []).toHaveLength(0);
    });

    test('should exclude patient members from clinic list', async () => {
      const app = createTestApp(db, { userId: patientUserId });

      const response = await testRoute<Array<{ id: string }>>(app, 'GET', '/organizations');

      expect(response.status).toBe(200);
      const orgIds = Array.isArray(response.body) ? response.body.map((o) => o.id) : [];
      expect(orgIds).not.toContain(organizationId);
    });
  });
});
