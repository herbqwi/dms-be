import { and, eq, gte, inArray, isNull, notInArray } from 'drizzle-orm';

import type { Database } from '../db';
import { invoice, payment, patient, treatmentPlan, treatmentProcedure } from '../db/schema';
import { recalculateAndUpdateEstimatedCost, syncLinkedInvoicesTotalAmount } from '../api/v1/treatment-plans/treatment-plans.helpers';

export type DeletionScope = 'dentist' | 'patient';

const getStartOfTodayUtc = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const buildScopeCondition = (scope: DeletionScope, scopeId: string) =>
  scope === 'dentist' ? eq(treatmentPlan.dentistId, scopeId) : eq(treatmentPlan.patientId, scopeId);

const uniqueStrings = (values: string[]) => Array.from(new Set(values));

export const findFuturePaidProcedures = async (
  db: Database,
  scope: DeletionScope,
  scopeId: string
): Promise<{ procedureId: string; treatmentPlanId: string }[]> => {
  const startOfToday = getStartOfTodayUtc();
  const scopeCondition = buildScopeCondition(scope, scopeId);
  return db
    .select({
      procedureId: treatmentProcedure.id,
      treatmentPlanId: treatmentProcedure.treatmentPlanId,
    })
    .from(treatmentProcedure)
    .innerJoin(treatmentPlan, eq(treatmentProcedure.treatmentPlanId, treatmentPlan.id))
    .innerJoin(invoice, eq(invoice.treatmentPlanId, treatmentPlan.id))
    .innerJoin(payment, eq(payment.invoiceId, invoice.id))
    .where(and(scopeCondition, gte(treatmentProcedure.scheduledAt, startOfToday)));
};

const findPaidTreatmentPlanIds = async (
  db: Database,
  scope: DeletionScope,
  scopeId: string
): Promise<string[]> => {
  const scopeCondition = buildScopeCondition(scope, scopeId);
  const rows = await db
    .select({ treatmentPlanId: treatmentPlan.id })
    .from(treatmentPlan)
    .innerJoin(invoice, eq(invoice.treatmentPlanId, treatmentPlan.id))
    .innerJoin(payment, eq(payment.invoiceId, invoice.id))
    .where(scopeCondition)
    .groupBy(treatmentPlan.id);
  return rows.map((row) => row.treatmentPlanId);
};

const syncTreatmentPlanTotals = async (db: Database, treatmentPlanIds: string[]): Promise<void> => {
  for (const treatmentPlanId of treatmentPlanIds) {
    const newEstimatedCost = await recalculateAndUpdateEstimatedCost(db, treatmentPlanId);
    await syncLinkedInvoicesTotalAmount(db, treatmentPlanId, newEstimatedCost);
  }
};

export const deleteFutureUnpaidProcedures = async (
  db: Database,
  scope: DeletionScope,
  scopeId: string
): Promise<string[]> => {
  const startOfToday = getStartOfTodayUtc();
  const scopeCondition = buildScopeCondition(scope, scopeId);
  const paidTreatmentPlanIds = await findPaidTreatmentPlanIds(db, scope, scopeId);
  const conditions = [scopeCondition, gte(treatmentProcedure.scheduledAt, startOfToday)];
  if (paidTreatmentPlanIds.length > 0) {
    conditions.push(notInArray(treatmentProcedure.treatmentPlanId, paidTreatmentPlanIds));
  }
  const procedures = await db
    .select({
      procedureId: treatmentProcedure.id,
      treatmentPlanId: treatmentProcedure.treatmentPlanId,
    })
    .from(treatmentProcedure)
    .innerJoin(treatmentPlan, eq(treatmentProcedure.treatmentPlanId, treatmentPlan.id))
    .where(and(...conditions));
  const procedureIds = procedures.map((proc) => proc.procedureId);
  if (procedureIds.length === 0) {
    return [];
  }
  await db.delete(treatmentProcedure).where(inArray(treatmentProcedure.id, procedureIds));
  const affectedPlanIds = uniqueStrings(procedures.map((proc) => proc.treatmentPlanId));
  await syncTreatmentPlanTotals(db, affectedPlanIds);
  return affectedPlanIds;
};

export const cleanupEmptyTreatmentPlans = async (
  db: Database,
  treatmentPlanIds: string[]
): Promise<string[]> => {
  if (treatmentPlanIds.length === 0) {
    return [];
  }
  const emptyPlans = await db
    .select({ treatmentPlanId: treatmentPlan.id })
    .from(treatmentPlan)
    .leftJoin(treatmentProcedure, eq(treatmentProcedure.treatmentPlanId, treatmentPlan.id))
    .where(and(inArray(treatmentPlan.id, treatmentPlanIds), isNull(treatmentProcedure.id)));
  const emptyPlanIds = uniqueStrings(emptyPlans.map((plan) => plan.treatmentPlanId));
  if (emptyPlanIds.length === 0) {
    return [];
  }
  const paidPlans = await db
    .select({ treatmentPlanId: invoice.treatmentPlanId })
    .from(invoice)
    .innerJoin(payment, eq(payment.invoiceId, invoice.id))
    .where(inArray(invoice.treatmentPlanId, emptyPlanIds));
  const paidPlanIds = new Set(paidPlans.map((plan) => plan.treatmentPlanId).filter(Boolean));
  const deletablePlanIds = emptyPlanIds.filter((id) => !paidPlanIds.has(id));
  if (deletablePlanIds.length === 0) {
    return [];
  }
  await db
    .delete(invoice)
    .where(
      and(
        inArray(invoice.treatmentPlanId, deletablePlanIds),
        eq(invoice.totalAmount, 0),
        eq(invoice.paidAmount, 0)
      )
    );
  await db.delete(treatmentPlan).where(inArray(treatmentPlan.id, deletablePlanIds));
  return deletablePlanIds;
};

export const cleanupEmptyInvoices = async (
  db: Database,
  options: { patientId?: string; treatmentPlanIds?: string[] }
): Promise<string[]> => {
  const conditions = [eq(invoice.totalAmount, 0), eq(invoice.paidAmount, 0)];
  if (options.patientId) {
    conditions.push(eq(invoice.patientId, options.patientId));
  }
  if (options.treatmentPlanIds && options.treatmentPlanIds.length > 0) {
    conditions.push(inArray(invoice.treatmentPlanId, options.treatmentPlanIds));
  }
  const emptyInvoices = await db
    .select({ invoiceId: invoice.id })
    .from(invoice)
    .where(and(...conditions));
  const invoiceIds = emptyInvoices.map((inv) => inv.invoiceId);
  if (invoiceIds.length === 0) {
    return [];
  }
  const paidInvoices = await db
    .select({ invoiceId: payment.invoiceId })
    .from(payment)
    .where(inArray(payment.invoiceId, invoiceIds));
  const paidInvoiceIds = new Set(paidInvoices.map((inv) => inv.invoiceId));
  const deletableInvoiceIds = invoiceIds.filter((id) => !paidInvoiceIds.has(id));
  if (deletableInvoiceIds.length === 0) {
    return [];
  }
  await db.delete(invoice).where(inArray(invoice.id, deletableInvoiceIds));
  return deletableInvoiceIds;
};

export const isBillDeletable = async (db: Database, invoiceId: string): Promise<boolean> => {
  const invoiceRow = await db.query.invoice.findFirst({
    where: (inv, { eq }) => eq(inv.id, invoiceId),
    columns: { paidAmount: true },
  });
  if (!invoiceRow) {
    return false;
  }
  if (invoiceRow.paidAmount > 0) {
    return false;
  }
  const paymentRow = await db.query.payment.findFirst({
    where: (p, { eq }) => eq(p.invoiceId, invoiceId),
    columns: { id: true },
  });
  return !paymentRow;
};

export const clearPrimaryDentistReferences = async (
  db: Database,
  dentistId: string
): Promise<void> => {
  await db
    .update(patient)
    .set({ primaryDentistId: null })
    .where(eq(patient.primaryDentistId, dentistId));
};
