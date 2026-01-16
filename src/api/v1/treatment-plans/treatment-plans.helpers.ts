import { and, eq, inArray, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  dentist,
  invoice,
  patient,
  treatmentPlan,
  treatmentProcedure,
  user,
} from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import type { TreatmentPlanResponse } from './treatment-plans.schema';

export { ensureOrganizationAccess };

export const checkTreatmentPlanAccess = createAccessChecker(
  'Treatment plan',
  async (db, treatmentPlanId) =>
    db.query.treatmentPlan.findFirst({
      where: (p, { eq }) => eq(p.id, treatmentPlanId),
      columns: { id: true, organizationId: true },
    })
);

export const checkProcedureAccess = async (
  db: Database,
  procedureId: string,
  treatmentPlanId: string
): Promise<void> => {
  const existingProcedure = await db.query.treatmentProcedure.findFirst({
    where: (procedures, { eq, and }) =>
      and(eq(procedures.id, procedureId), eq(procedures.treatmentPlanId, treatmentPlanId)),
    columns: { id: true },
  });

  if (!existingProcedure) {
    throw new NotFoundException('Procedure not found');
  }
};

export const fetchTreatmentPlanWithRelations = async (
  db: Database,
  treatmentPlanId: string
): Promise<TreatmentPlanResponse> => {
  const [planData, procedures, linkedInvoice] = await Promise.all([
    db
      .select({
        treatmentPlan: treatmentPlan,
        patient: {
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
        },
        dentist: {
          id: dentist.id,
        },
        user: {
          id: user.id,
          name: user.name,
        },
        totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
      })
      .from(treatmentPlan)
      .innerJoin(patient, eq(treatmentPlan.patientId, patient.id))
      .innerJoin(dentist, eq(treatmentPlan.dentistId, dentist.id))
      .innerJoin(user, eq(dentist.userId, user.id))
      .leftJoin(invoice, eq(invoice.treatmentPlanId, treatmentPlan.id))
      .where(eq(treatmentPlan.id, treatmentPlanId))
      .groupBy(
        treatmentPlan.id,
        patient.id,
        patient.firstName,
        patient.lastName,
        dentist.id,
        user.id,
        user.name
      )
      .limit(1),
    db.query.treatmentProcedure.findMany({
      where: (procs, { eq }) => eq(procs.treatmentPlanId, treatmentPlanId),
      orderBy: (procs, { asc }) => [asc(procs.stepOrder)],
    }),
    db.query.invoice.findFirst({
      where: (inv, { eq }) => eq(inv.treatmentPlanId, treatmentPlanId),
      columns: { id: true, invoiceNumber: true, status: true },
      orderBy: (inv, { desc }) => [desc(inv.createdAt)],
    }),
  ]);

  const row = planData[0];
  if (!row) {
    throw new NotFoundException('Treatment plan not found');
  }

  return {
    ...row.treatmentPlan,
    totalPaid: Number(row.totalPaid),
    patient: row.patient,
    dentist: {
      id: row.dentist.id,
      user: row.user,
    },
    procedures,
    invoice: linkedInvoice ?? null,
  };
};

/**
 * Calculate the total cost of all procedures for a treatment plan.
 * Returns 0 if no procedures exist.
 */
export const calculateProceduresTotalCost = async (
  db: Database,
  treatmentPlanId: string
): Promise<number> => {
  const [result] = await db
    .select({
      totalCost: sql<number>`COALESCE(SUM(${treatmentProcedure.cost}), 0)::integer`.as('total_cost'),
    })
    .from(treatmentProcedure)
    .where(eq(treatmentProcedure.treatmentPlanId, treatmentPlanId));

  return Number(result?.totalCost ?? 0);
};

/**
 * Recalculate and update the treatment plan's estimatedCost based on procedure costs.
 * Returns the new estimatedCost value.
 */
export const recalculateAndUpdateEstimatedCost = async (
  db: Database,
  treatmentPlanId: string
): Promise<number> => {
  const newEstimatedCost = await calculateProceduresTotalCost(db, treatmentPlanId);

  await db
    .update(treatmentPlan)
    .set({ estimatedCost: newEstimatedCost })
    .where(eq(treatmentPlan.id, treatmentPlanId));

  return newEstimatedCost;
};

/**
 * Sync linked invoices' totalAmount with the treatment plan's estimatedCost.
 * Only updates invoices with status 'draft', 'pending', or 'partial'.
 * Paid and cancelled invoices are not modified.
 */
export const syncLinkedInvoicesTotalAmount = async (
  db: Database,
  treatmentPlanId: string,
  newTotalAmount: number
): Promise<void> => {
  // Only update invoices that haven't been fully paid or cancelled
  const updatableStatuses = ['draft', 'pending', 'partial'] as const;

  await db
    .update(invoice)
    .set({ totalAmount: newTotalAmount })
    .where(
      and(
        eq(invoice.treatmentPlanId, treatmentPlanId),
        inArray(invoice.status, updatableStatuses)
      )
    );
};
