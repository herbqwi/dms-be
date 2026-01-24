import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Sql } from 'postgres';

import * as schema from '../../src/db/schema';
import { createTestDb, type TestDatabase } from '../helpers/test-db';
import {
  createFullTestContext,
  createTestDentist,
  createTestInvoice,
  createTestPatient,
  createTestPayment,
  createTestProcedure,
  createTestTreatmentPlan,
  createTestUser,
} from '../helpers/test-factories';
import { createTestApp, testRoute } from '../helpers/test-utils';

describe('Deletion Scenarios', () => {
  let db: TestDatabase;
  let client: Sql;
  let cleanup: () => Promise<void>;
  let organizationId: string;
  let userId: string;

  beforeAll(async () => {
    const testDb = createTestDb();
    db = testDb.db;
    client = testDb.client;
    const context = await createFullTestContext(db, { plan: 'professional' });
    organizationId = context.organization.id;
    userId = context.user.id;
    cleanup = context.cleanup;
  });

  afterAll(async () => {
    await cleanup();
    await client.end();
  });

  describe('Dentist deletion', () => {
    test('blocks deletion when future paid procedure exists', async () => {
      const dentist = await createTestDentist(db, organizationId);
      const patient = await createTestPatient(db, organizationId);
      const plan = await createTestTreatmentPlan(db, organizationId, patient.id, dentist.id);
      await createTestProcedure(db, plan.id, {
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
      const inv = await createTestInvoice(db, organizationId, patient.id, {
        treatmentPlanId: plan.id,
        status: 'partial',
      });
      await createTestPayment(db, inv.id, { amount: 10000 });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(app, 'DELETE', `/dentists/${dentist.id}`);

      expect(response.status).toBe(400);
      const dentistRow = await db.query.dentist.findFirst({
        where: (d, { eq }) => eq(d.id, dentist.id),
        columns: { deletedAt: true },
      });
      expect(dentistRow?.deletedAt).toBeNull();
    });

    test('soft deletes dentist and keeps past procedures', async () => {
      const dentist = await createTestDentist(db, organizationId);
      const patient = await createTestPatient(db, organizationId);
      const plan = await createTestTreatmentPlan(db, organizationId, patient.id, dentist.id);
      await createTestProcedure(db, plan.id, {
        scheduledAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(app, 'DELETE', `/dentists/${dentist.id}`);

      expect(response.status).toBe(204);
      const dentistRow = await db.query.dentist.findFirst({
        where: (d, { eq }) => eq(d.id, dentist.id),
        columns: { deletedAt: true },
      });
      expect(dentistRow?.deletedAt).not.toBeNull();
      const planRow = await db.query.treatmentPlan.findFirst({
        where: (p, { eq }) => eq(p.id, plan.id),
        columns: { id: true },
      });
      expect(planRow?.id).toBe(plan.id);
      const procedures = await db.query.treatmentProcedure.findMany({
        where: (p, { eq }) => eq(p.treatmentPlanId, plan.id),
        columns: { id: true },
      });
      expect(procedures.length).toBe(1);
    });

    test('removes future unpaid procedures and cleans empty plans and invoices', async () => {
      const dentist = await createTestDentist(db, organizationId);
      const patient = await createTestPatient(db, organizationId);
      const plan = await createTestTreatmentPlan(db, organizationId, patient.id, dentist.id);
      await createTestProcedure(db, plan.id, {
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
      const inv = await createTestInvoice(db, organizationId, patient.id, {
        treatmentPlanId: plan.id,
        status: 'pending',
      });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(app, 'DELETE', `/dentists/${dentist.id}`);

      expect(response.status).toBe(204);
      const procedureRows = await db.query.treatmentProcedure.findMany({
        where: (p, { eq }) => eq(p.treatmentPlanId, plan.id),
        columns: { id: true },
      });
      expect(procedureRows.length).toBe(0);
      const planRow = await db.query.treatmentPlan.findFirst({
        where: (p, { eq }) => eq(p.id, plan.id),
        columns: { id: true },
      });
      expect(planRow).toBeUndefined();
      const invoiceRow = await db.query.invoice.findFirst({
        where: (i, { eq }) => eq(i.id, inv.id),
        columns: { id: true },
      });
      expect(invoiceRow).toBeUndefined();
    });

    test('keeps dentist data visible in treatment plan history', async () => {
      const dentist = await createTestDentist(db, organizationId);
      const patient = await createTestPatient(db, organizationId);
      const plan = await createTestTreatmentPlan(db, organizationId, patient.id, dentist.id);
      await createTestProcedure(db, plan.id, {
        scheduledAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      const app = createTestApp(db, { userId, organizationId });
      const deleteResponse = await testRoute(app, 'DELETE', `/dentists/${dentist.id}`);

      expect(deleteResponse.status).toBe(204);

      const response = await testRoute(app, 'GET', '/treatment-plans', {
        query: { page: '1', limit: '10', patientId: patient.id },
      });

      expect(response.status).toBe(200);
      const plans = (response.body as { data: { id: string; dentist?: { user?: { name?: string } } }[] })
        .data;
      const matched = plans.find((p) => p.id === plan.id);
      expect(matched?.dentist?.user?.name).toBeTruthy();
    });
  });

  describe('Staff deletion', () => {
    test('blocks deleting clinic owner', async () => {
      const ownerMember = await db.query.member.findFirst({
        where: (m, { and, eq }) => and(eq(m.organizationId, organizationId), eq(m.userId, userId)),
        columns: { id: true },
      });
      expect(ownerMember?.id).toBeTruthy();

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(
        app,
        'DELETE',
        `/organizations/${organizationId}/members/${ownerMember!.id}`
      );

      expect(response.status).toBe(400);
    });

    test('removes non-dentist staff member', async () => {
      const user = await createTestUser(db);
      const memberId = `member-${Date.now()}-${Math.random()}`;
      await db.insert(schema.member).values({
        id: memberId,
        userId: user.id,
        organizationId,
        role: 'member',
      });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(
        app,
        'DELETE',
        `/organizations/${organizationId}/members/${memberId}`
      );

      expect(response.status).toBe(204);
      const memberRow = await db.query.member.findFirst({
        where: (m, { eq }) => eq(m.id, memberId),
        columns: { id: true },
      });
      expect(memberRow).toBeUndefined();
    });

    test('applies dentist deletion before removing staff', async () => {
      const user = await createTestUser(db);
      const dentist = await createTestDentist(db, organizationId, user.id);
      const memberId = `member-${Date.now()}-${Math.random()}`;
      await db.insert(schema.member).values({
        id: memberId,
        userId: user.id,
        organizationId,
        role: 'dentist',
      });
      const patient = await createTestPatient(db, organizationId);
      const plan = await createTestTreatmentPlan(db, organizationId, patient.id, dentist.id);
      await createTestProcedure(db, plan.id, {
        scheduledAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(
        app,
        'DELETE',
        `/organizations/${organizationId}/members/${memberId}`
      );

      expect(response.status).toBe(204);
      const dentistRow = await db.query.dentist.findFirst({
        where: (d, { eq }) => eq(d.id, dentist.id),
        columns: { deletedAt: true },
      });
      expect(dentistRow?.deletedAt).not.toBeNull();
      const memberRow = await db.query.member.findFirst({
        where: (m, { eq }) => eq(m.id, memberId),
        columns: { id: true },
      });
      expect(memberRow).toBeUndefined();
    });
  });

  describe('Patient deletion', () => {
    test('blocks deletion when future paid procedure exists', async () => {
      const dentist = await createTestDentist(db, organizationId);
      const patient = await createTestPatient(db, organizationId);
      const plan = await createTestTreatmentPlan(db, organizationId, patient.id, dentist.id);
      await createTestProcedure(db, plan.id, {
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
      const inv = await createTestInvoice(db, organizationId, patient.id, {
        treatmentPlanId: plan.id,
        status: 'partial',
      });
      await createTestPayment(db, inv.id, { amount: 10000 });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(app, 'DELETE', `/patients/${patient.id}`);

      expect(response.status).toBe(400);
      const patientRow = await db.query.patient.findFirst({
        where: (p, { eq }) => eq(p.id, patient.id),
        columns: { id: true },
      });
      expect(patientRow?.id).toBe(patient.id);
    });

    test('deletes patient after removing future unpaid procedures', async () => {
      const dentist = await createTestDentist(db, organizationId);
      const patient = await createTestPatient(db, organizationId);
      const plan = await createTestTreatmentPlan(db, organizationId, patient.id, dentist.id);
      await createTestProcedure(db, plan.id, {
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });
      await createTestInvoice(db, organizationId, patient.id, {
        treatmentPlanId: plan.id,
        status: 'pending',
      });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(app, 'DELETE', `/patients/${patient.id}`);

      expect(response.status).toBe(204);
      const patientRow = await db.query.patient.findFirst({
        where: (p, { eq }) => eq(p.id, patient.id),
        columns: { id: true },
      });
      expect(patientRow).toBeUndefined();
      const planRow = await db.query.treatmentPlan.findFirst({
        where: (p, { eq }) => eq(p.id, plan.id),
        columns: { id: true },
      });
      expect(planRow).toBeUndefined();
    });
  });

  describe('Invoice deletion', () => {
    test('blocks deletion when payments exist', async () => {
      const patient = await createTestPatient(db, organizationId);
      const inv = await createTestInvoice(db, organizationId, patient.id, {
        totalAmount: 10000,
        paidAmount: 0,
        status: 'partial',
      });
      await createTestPayment(db, inv.id, { amount: 5000 });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(app, 'DELETE', `/invoices/${inv.id}`);

      expect(response.status).toBe(400);
    });

    test('deletes empty invoice', async () => {
      const patient = await createTestPatient(db, organizationId);
      const inv = await createTestInvoice(db, organizationId, patient.id, {
        totalAmount: 0,
        paidAmount: 0,
        status: 'draft',
      });

      const app = createTestApp(db, { userId, organizationId });
      const response = await testRoute(app, 'DELETE', `/invoices/${inv.id}`);

      expect(response.status).toBe(204);
      const invoiceRow = await db.query.invoice.findFirst({
        where: (i, { eq }) => eq(i.id, inv.id),
        columns: { id: true },
      });
      expect(invoiceRow).toBeUndefined();
    });
  });
});
