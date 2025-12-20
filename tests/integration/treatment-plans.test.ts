import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestDentist,
  createTestPatient,
  createTestProcedure,
  createTestTreatmentPlan,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

describe('Treatment Plans API', () => {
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

  describe('POST /treatment-plans - Create treatment plan', () => {
    test('should create treatment plan with valid data', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', '/treatment-plans', {
        body: {
          patientId: testPatientId,
          dentistId: testDentistId,
          title: 'Root Canal Treatment',
          description: 'Complete root canal procedure for molar',
          toothNumber: '16',
          estimatedCost: 80000,
          notes: 'Patient has dental anxiety',
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('title', 'Root Canal Treatment');
      expect(response.body).toHaveProperty('status', 'pending');
      expect(response.body).toHaveProperty('estimatedCost', 80000);
    });

    test('should create treatment plan with procedures', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'POST', '/treatment-plans', {
        body: {
          patientId: testPatientId,
          dentistId: testDentistId,
          title: 'Full Treatment Plan',
          estimatedCost: 150000,
          procedures: [
            { name: 'Cleaning', cost: 5000, stepOrder: 1 },
            { name: 'X-Ray', cost: 3000, stepOrder: 2 },
            { name: 'Filling', cost: 15000, stepOrder: 3 },
          ],
        },
      });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('procedures');
      const procedures = (response.body as { procedures: object[] }).procedures;
      expect(procedures.length).toBe(3);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'POST', '/treatment-plans', {
        body: {
          patientId: testPatientId,
          dentistId: testDentistId,
          title: 'Test Plan',
        },
      });

      expect(response.status).toBe(401);
    });

    test('should return 400 without active organization', async () => {
      const app = createTestApp(db, { userId, organizationId: null });

      const response = await testRoute(app, 'POST', '/treatment-plans', {
        body: {
          patientId: testPatientId,
          dentistId: testDentistId,
          title: 'Test Plan',
        },
      });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /treatment-plans - List treatment plans', () => {
    beforeAll(async () => {
      await createTestTreatmentPlan(db, organizationId, testPatientId, testDentistId, {
        title: 'Plan A',
        status: 'pending',
      });
      await createTestTreatmentPlan(db, organizationId, testPatientId, testDentistId, {
        title: 'Plan B',
        status: 'in_progress',
      });
    });

    test('should list treatment plans with pagination', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/treatment-plans', {
        query: { page: '1', limit: '10' },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('meta');
      expect(Array.isArray((response.body as { data: unknown[] }).data)).toBe(true);
    });

    test('should filter treatment plans by status', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/treatment-plans', {
        query: { status: 'pending' },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { status: string }[] }).data;
      expect(data.every((tp) => tp.status === 'pending')).toBe(true);
    });

    test('should filter treatment plans by patient', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/treatment-plans', {
        query: { patientId: testPatientId },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { patientId: string }[] }).data;
      expect(data.every((tp) => tp.patientId === testPatientId)).toBe(true);
    });

    test('should filter treatment plans by dentist', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', '/treatment-plans', {
        query: { dentistId: testDentistId },
      });

      expect(response.status).toBe(200);
      const data = (response.body as { data: { dentistId: string }[] }).data;
      expect(data.every((tp) => tp.dentistId === testDentistId)).toBe(true);
    });

    test('should return 401 without authentication', async () => {
      const app = createTestApp(db, { authenticated: false });

      const response = await testRoute(app, 'GET', '/treatment-plans');

      expect(response.status).toBe(401);
    });
  });

  describe('GET /treatment-plans/:treatmentPlanId - Get treatment plan', () => {
    let testPlanId: string;

    beforeAll(async () => {
      const testPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        testPatientId,
        testDentistId,
        { title: 'Get Test Plan' }
      );
      testPlanId = testPlan.id;

      await createTestProcedure(db, testPlanId, { name: 'Test Procedure' });
    });

    test('should get treatment plan with procedures', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/treatment-plans/${testPlanId}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id', testPlanId);
      expect(response.body).toHaveProperty('title', 'Get Test Plan');
      expect(response.body).toHaveProperty('procedures');
    });

    test('should return 404 for non-existent treatment plan', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'GET', `/treatment-plans/${fakeId}`);

      expect(response.status).toBe(404);
    });

    test('should return 403 for treatment plan from another organization', async () => {
      const otherContext = await createFullTestContext(db, { plan: 'professional' });
      const otherPatient = await createTestPatient(db, otherContext.organization.id);
      const otherDentist = await createTestDentist(db, otherContext.organization.id);
      const otherPlan = await createTestTreatmentPlan(
        db,
        otherContext.organization.id,
        otherPatient.id,
        otherDentist.id
      );

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'GET', `/treatment-plans/${otherPlan.id}`);

      expect(response.status).toBe(403);

      await db.delete(schema.treatmentPlan).where(eq(schema.treatmentPlan.id, otherPlan.id));
      await db.delete(schema.patient).where(eq(schema.patient.id, otherPatient.id));
      await db.delete(schema.dentist).where(eq(schema.dentist.id, otherDentist.id));
      await otherContext.cleanup();
    });
  });

  describe('PATCH /treatment-plans/:treatmentPlanId - Update treatment plan', () => {
    let updatePlanId: string;

    beforeAll(async () => {
      const testPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        testPatientId,
        testDentistId,
        { title: 'Update Test Plan' }
      );
      updatePlanId = testPlan.id;
    });

    test('should update treatment plan', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'PATCH', `/treatment-plans/${updatePlanId}`, {
        body: {
          title: 'Updated Plan Title',
          status: 'in_progress',
          notes: 'Started treatment',
        },
      });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('title', 'Updated Plan Title');
      expect(response.body).toHaveProperty('status', 'in_progress');
      expect(response.body).toHaveProperty('notes', 'Started treatment');
    });

    test('should return 404 for non-existent treatment plan', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'PATCH', `/treatment-plans/${fakeId}`, {
        body: { title: 'Test' },
      });

      expect(response.status).toBe(404);
    });
  });

  describe('DELETE /treatment-plans/:treatmentPlanId - Delete treatment plan', () => {
    test('should delete treatment plan and cascade procedures', async () => {
      const testPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        testPatientId,
        testDentistId,
        { title: 'Delete Test Plan' }
      );
      await createTestProcedure(db, testPlan.id, { name: 'Procedure to Delete' });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(app, 'DELETE', `/treatment-plans/${testPlan.id}`);

      expect(response.status).toBe(204);

      const getResponse = await testRoute(app, 'GET', `/treatment-plans/${testPlan.id}`);
      expect(getResponse.status).toBe(404);
    });

    test('should return 404 for non-existent treatment plan', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'DELETE', `/treatment-plans/${fakeId}`);

      expect(response.status).toBe(404);
    });
  });

  describe('POST /treatment-plans/:treatmentPlanId/procedures - Add procedure', () => {
    let procedurePlanId: string;

    beforeAll(async () => {
      const testPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        testPatientId,
        testDentistId,
        { title: 'Procedure Test Plan' }
      );
      procedurePlanId = testPlan.id;
    });

    test('should add procedure to treatment plan', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(
        app,
        'POST',
        `/treatment-plans/${procedurePlanId}/procedures`,
        {
          body: {
            name: 'New Procedure',
            description: 'Procedure description',
            toothNumber: '14',
            cost: 25000,
            stepOrder: 1,
          },
        }
      );

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('id');
      expect(response.body).toHaveProperty('name', 'New Procedure');
      expect(response.body).toHaveProperty('cost', 25000);
      expect(response.body).toHaveProperty('status', 'pending');
    });

    test('should return 404 for non-existent treatment plan', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(app, 'POST', `/treatment-plans/${fakeId}/procedures`, {
        body: {
          name: 'Test Procedure',
          cost: 1000,
        },
      });

      expect(response.status).toBe(404);
    });
  });

  describe('PATCH /treatment-plans/:treatmentPlanId/procedures/:procedureId - Update procedure', () => {
    let updateProcedurePlanId: string;
    let updateProcedureId: string;

    beforeAll(async () => {
      const testPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        testPatientId,
        testDentistId,
        { title: 'Update Procedure Plan' }
      );
      updateProcedurePlanId = testPlan.id;

      const procedure = await createTestProcedure(db, testPlan.id, {
        name: 'Update Me Procedure',
      });
      updateProcedureId = procedure.id;
    });

    test('should update procedure', async () => {
      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(
        app,
        'PATCH',
        `/treatment-plans/${updateProcedurePlanId}/procedures/${updateProcedureId}`,
        {
          body: {
            name: 'Updated Procedure Name',
            status: 'completed',
            cost: 30000,
          },
        }
      );

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('name', 'Updated Procedure Name');
      expect(response.body).toHaveProperty('status', 'completed');
      expect(response.body).toHaveProperty('cost', 30000);
    });

    test('should return 404 for non-existent procedure', async () => {
      const app = createTestApp(db, { userId, organizationId });
      const fakeProcedureId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(
        app,
        'PATCH',
        `/treatment-plans/${updateProcedurePlanId}/procedures/${fakeProcedureId}`,
        {
          body: { name: 'Test' },
        }
      );

      expect(response.status).toBe(404);
    });
  });

  describe('DELETE /treatment-plans/:treatmentPlanId/procedures/:procedureId - Delete procedure', () => {
    test('should delete procedure', async () => {
      const testPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        testPatientId,
        testDentistId,
        { title: 'Delete Procedure Plan' }
      );
      const procedure = await createTestProcedure(db, testPlan.id, {
        name: 'Delete Me Procedure',
      });

      const app = createTestApp(db, { userId, organizationId });

      const response = await testRoute(
        app,
        'DELETE',
        `/treatment-plans/${testPlan.id}/procedures/${procedure.id}`
      );

      expect(response.status).toBe(204);
    });

    test('should return 404 for non-existent procedure', async () => {
      const testPlan = await createTestTreatmentPlan(
        db,
        organizationId,
        testPatientId,
        testDentistId,
        { title: 'No Procedure Plan' }
      );

      const app = createTestApp(db, { userId, organizationId });
      const fakeProcedureId = '00000000-0000-0000-0000-000000000000';

      const response = await testRoute(
        app,
        'DELETE',
        `/treatment-plans/${testPlan.id}/procedures/${fakeProcedureId}`
      );

      expect(response.status).toBe(404);
    });
  });
});
