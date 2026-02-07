import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestAppointment,
  createTestDentist,
  createTestPatient,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

describe('Appointments API', () => {
  let db: TestDatabase;
  let client: Sql;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;
  let testPatientId: string;
  let testDentistId: string;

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

    const testDentist = await createTestDentist(db, organizationId);
    testDentistId = testDentist.id;
  });

  afterAll(async () => {
    await cleanup();
    await client.end();
  });

  describe('POST /appointments - Create appointment', () => {
    test('should create appointment with valid data', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const startTime = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);

      const response = await testRoute(app, 'POST', '/appointments', {
        body: {
          patientId: testPatientId,
          dentistId: testDentistId,
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
          notes: 'Regular checkup',
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('patientId', testPatientId);
      expect(response.body).toHaveProperty('dentistId', testDentistId);
      expect(response.body).toHaveProperty('status', 'scheduled');
    });

    test('should create appointment with title', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const startTime = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
      const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);

      const response = await testRoute(app, 'POST', '/appointments', {
        body: {
          patientId: testPatientId,
          dentistId: testDentistId,
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
          title: 'Teeth Cleaning',
          notes: 'Regular checkup',
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('title', 'Teeth Cleaning');
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'POST', '/appointments', {
        body: {
          patientId: testPatientId,
          dentistId: testDentistId,
          startTime: new Date().toISOString(),
          endTime: new Date().toISOString(),
        },
      });

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'POST', '/appointments', {
        body: {
          patientId: testPatientId,
          dentistId: testDentistId,
          startTime: new Date().toISOString(),
          endTime: new Date().toISOString(),
        },
      });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /appointments - List appointments', () => {
    beforeAll(async () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(9, 0, 0, 0);

      await createTestAppointment(db, organizationId, testPatientId, testDentistId, {
        startTime: tomorrow,
        endTime: new Date(tomorrow.getTime() + 60 * 60 * 1000),
        status: 'scheduled',
      });

      const dayAfter = new Date(tomorrow);
      dayAfter.setDate(dayAfter.getDate() + 1);

      await createTestAppointment(db, organizationId, testPatientId, testDentistId, {
        startTime: dayAfter,
        endTime: new Date(dayAfter.getTime() + 60 * 60 * 1000),
        status: 'confirmed',
      });
    });

    test('should list appointments with pagination', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/appointments', {
        query: { page: '1', limit: '10' },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('meta');
      expect(Array.isArray((response.body as { data: unknown[] }).data)).toBe(true);
    });

    test('should filter appointments by patient', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/appointments', {
        query: { patientId: testPatientId },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { patientId: string }[] }).data;
      expect(data.every((a) => a.patientId === testPatientId)).toBe(true);
    });

    test('should filter appointments by dentist', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/appointments', {
        query: { dentistId: testDentistId },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { dentistId: string }[] }).data;
      expect(data.every((a) => a.dentistId === testDentistId)).toBe(true);
    });

    test('should filter appointments by status', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/appointments', {
        query: { status: 'confirmed' },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { status: string }[] }).data;
      expect(data.every((a) => a.status === 'confirmed')).toBe(true);
    });

    test('should filter appointments by date range', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const startDate = new Date();
      const endDate = new Date();
      endDate.setDate(endDate.getDate() + 7);

      const response = await testRoute(app, 'GET', '/appointments', {
        query: {
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/appointments');

      expect(response.status).toBe(401);
    });
  });

  describe('GET /appointments/:appointmentId - Get appointment', () => {
    let testAppointmentId: string;

    beforeAll(async () => {
      const testAppointment = await createTestAppointment(
        db,
        organizationId,
        testPatientId,
        testDentistId
      );
      testAppointmentId = testAppointment.id;
    });

    test('should get appointment by id', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/appointments/${testAppointmentId}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id', testAppointmentId);
      expect(response.body).toHaveProperty('patientId', testPatientId);
      expect(response.body).toHaveProperty('dentistId', testDentistId);
    });

    test('should return 404 for non-existent appointment', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'GET', `/appointments/${fakeId}`);

      expect(response.status).toBe(404);
    });

    test('should return 403 for appointment from another organization', async () => {
      const otherContext = await createFullTestContext(db, { plan: 'professional' });
      const otherPatient = await createTestPatient(db, otherContext.organization.id);
      const otherDentist = await createTestDentist(db, otherContext.organization.id);
      const otherAppointment = await createTestAppointment(
        db,
        otherContext.organization.id,
        otherPatient.id,
        otherDentist.id
      );

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/appointments/${otherAppointment.id}`);

      expect(response.status).toBe(403);

      await db.delete(schema.appointment).where(eq(schema.appointment.id, otherAppointment.id));
      await db.delete(schema.patient).where(eq(schema.patient.id, otherPatient.id));
      await db.delete(schema.dentist).where(eq(schema.dentist.id, otherDentist.id));
      await otherContext.cleanup();
    });
  });

  describe('PATCH /appointments/:appointmentId - Update appointment', () => {
    let updateAppointmentId: string;

    beforeAll(async () => {
      const testAppointment = await createTestAppointment(
        db,
        organizationId,
        testPatientId,
        testDentistId
      );
      updateAppointmentId = testAppointment.id;
    });

    test('should reschedule appointment', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const newStartTime = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      const newEndTime = new Date(newStartTime.getTime() + 60 * 60 * 1000);

      const response = await testRoute(app, 'PATCH', `/appointments/${updateAppointmentId}`, {
        body: {
          startTime: newStartTime.toISOString(),
          endTime: newEndTime.toISOString(),
        },
      });

      expect(response.status).toBe(200);
      expect(new Date((response.body as { startTime: string }).startTime).getTime()).toBe(
        newStartTime.getTime()
      );
    });

    test('should update appointment status', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'PATCH', `/appointments/${updateAppointmentId}`, {
        body: {
          status: 'confirmed',
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('status', 'confirmed');
    });

    test('should update appointment notes', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'PATCH', `/appointments/${updateAppointmentId}`, {
        body: {
          notes: 'Patient requested morning appointment',
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('notes', 'Patient requested morning appointment');
    });

    test('should update appointment title', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'PATCH', `/appointments/${updateAppointmentId}`, {
        body: {
          title: 'Root Canal Treatment',
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('title', 'Root Canal Treatment');
    });

    test('should return 404 for non-existent appointment', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'PATCH', `/appointments/${fakeId}`, {
        body: { status: 'confirmed' },
      });

      expect(response.status).toBe(404);
    });
  });

  describe('Read-only appointment behavior', () => {
    test('should mark appointment as read-only when dentist is archived', async () => {
      const readOnlyPatient = await createTestPatient(db, organizationId);
      const readOnlyDentist = await createTestDentist(db, organizationId);
      const pastStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const readOnlyAppointment = await createTestAppointment(
        db,
        organizationId,
        readOnlyPatient.id,
        readOnlyDentist.id,
        {
          startTime: pastStart,
          endTime: new Date(pastStart.getTime() + 60 * 60 * 1000),
          status: 'completed',
        }
      );

      const app = createTestApp(db, { userId, organizationId });
      const archiveDentistResponse = await testRoute(
        app,
        'DELETE',
        `/dentists/${readOnlyDentist.id}`
      );
      expect(archiveDentistResponse.status).toBe(204);

      const detailResponse = await testRoute(
        app,
        'GET',
        `/appointments/${readOnlyAppointment.id}`
      );
      expect(detailResponse.status).toBe(200);
      expect(detailResponse.body).toHaveProperty('isReadOnly', true);
      expect(detailResponse.body).toHaveProperty('readOnlyReasons');
      expect(
        (detailResponse.body as { readOnlyReasons: string[] }).readOnlyReasons
      ).toContain('DENTIST_ARCHIVED');

      const updateResponse = await testRoute(
        app,
        'PATCH',
        `/appointments/${readOnlyAppointment.id}`,
        { body: { notes: 'Should be blocked' } }
      );
      expect(updateResponse.status).toBe(400);

      const deleteResponse = await testRoute(
        app,
        'DELETE',
        `/appointments/${readOnlyAppointment.id}`
      );
      expect(deleteResponse.status).toBe(400);
    });

    test('should keep historical appointments visible when patient is archived', async () => {
      const archivedPatient = await createTestPatient(db, organizationId);
      const activeDentist = await createTestDentist(db, organizationId);
      const pastStart = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
      const archivedPatientAppointment = await createTestAppointment(
        db,
        organizationId,
        archivedPatient.id,
        activeDentist.id,
        {
          startTime: pastStart,
          endTime: new Date(pastStart.getTime() + 60 * 60 * 1000),
          status: 'completed',
        }
      );

      const app = createTestApp(db, { userId, organizationId });
      const archivePatientResponse = await testRoute(
        app,
        'DELETE',
        `/patients/${archivedPatient.id}`
      );
      expect(archivePatientResponse.status).toBe(204);

      const listResponse = await testRoute(app, 'GET', '/appointments', {
        query: { page: '1', limit: '100' },
      });
      expect(listResponse.status).toBe(200);
      const data = (listResponse.body as { data: { id: string; isReadOnly: boolean; readOnlyReasons: string[] }[] }).data;
      const appointmentItem = data.find((item) => item.id === archivedPatientAppointment.id);
      expect(appointmentItem).toBeTruthy();
      expect(appointmentItem?.isReadOnly).toBe(true);
      expect(appointmentItem?.readOnlyReasons).toContain('PATIENT_ARCHIVED');
    });
  });

  describe('DELETE /appointments/:appointmentId - Delete appointment', () => {
    test('should soft delete appointment by setting status to cancelled', async () => {
      const testAppointment = await createTestAppointment(
        db,
        organizationId,
        testPatientId,
        testDentistId
      );

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'DELETE', `/appointments/${testAppointment.id}`);

      expect(response.status).toBe(204);

      const getResponse = await testRoute(app, 'GET', `/appointments/${testAppointment.id}`);
      expect(getResponse.status).toBe(200);
      expect(getResponse.body).toHaveProperty('status', 'cancelled');
    });

    test('should return 404 for non-existent appointment', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'DELETE', `/appointments/${fakeId}`);

      expect(response.status).toBe(404);
    });
  });
});
