import { and, eq, inArray, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  branch,
  dentist,
  invoice,
  patient,
  treatmentPlan,
  treatmentProcedure,
  user,
} from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import type { AppointmentStatus } from '../appointments/appointments.schema';
import type { TreatmentPlanReadOnlyReason, TreatmentPlanResponse } from './treatment-plans.schema';

export { ensureOrganizationAccess };

export const getTreatmentPlanReadOnlyReasons = (
  branchId: string | null,
  branchIsActive: boolean | null | undefined
): TreatmentPlanReadOnlyReason[] => {
  if (!branchId) {
    return [];
  }
  if (branchIsActive === false) {
    return ['BRANCH_ARCHIVED'];
  }
  return [];
};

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
  const planAlias = dentist;
  const planUserAlias = user;

  const latestInvoiceSq = db
    .select({
      treatmentPlanId: invoice.treatmentPlanId,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      invoiceStatus: invoice.status,
      rn: sql<number>`ROW_NUMBER() OVER (PARTITION BY ${invoice.treatmentPlanId} ORDER BY ${invoice.createdAt} DESC)`.as(
        'rn'
      ),
    })
    .from(invoice)
    .as('latest_invoice_sq');

  const [planData, procedureRows] = await Promise.all([
    db
      .select({
        treatmentPlan: treatmentPlan,
        patient: {
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
        },
        dentist: {
          id: planAlias.id,
        },
        user: {
          id: planUserAlias.id,
          name: planUserAlias.name,
        },
        branch: {
          isActive: branch.isActive,
        },
        totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
        linkedInvoiceId: latestInvoiceSq.invoiceId,
        linkedInvoiceNumber: latestInvoiceSq.invoiceNumber,
        linkedInvoiceStatus: latestInvoiceSq.invoiceStatus,
      })
      .from(treatmentPlan)
      .innerJoin(patient, eq(treatmentPlan.patientId, patient.id))
      .innerJoin(planAlias, eq(treatmentPlan.dentistId, planAlias.id))
      .innerJoin(planUserAlias, eq(planAlias.userId, planUserAlias.id))
      .leftJoin(branch, eq(treatmentPlan.branchId, branch.id))
      .leftJoin(invoice, eq(invoice.treatmentPlanId, treatmentPlan.id))
      .leftJoin(
        latestInvoiceSq,
        sql`${latestInvoiceSq.treatmentPlanId} = ${treatmentPlan.id} AND ${latestInvoiceSq.rn} = 1`
      )
      .where(eq(treatmentPlan.id, treatmentPlanId))
      .groupBy(
        treatmentPlan.id,
        patient.id,
        patient.firstName,
        patient.lastName,
        planAlias.id,
        planUserAlias.id,
        planUserAlias.name,
        branch.isActive,
        latestInvoiceSq.invoiceId,
        latestInvoiceSq.invoiceNumber,
        latestInvoiceSq.invoiceStatus
      )
      .limit(1),
    db.execute<{
      proc_id: string;
      treatment_plan_id: string;
      dentist_id: string | null;
      name: string;
      tooth_number: string | null;
      teeth_data: Record<
        string,
        { toothNumber: number; status: 'healthy' | 'warning' | 'danger'; comment?: string | null }
      > | null;
      description: string | null;
      cost: number;
      status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
      step_order: number;
      scheduled_at: Date | null;
      notes: string | null;
      created_at: Date;
      updated_at: Date;
      paid_amount: number;
      appt_id: string | null;
      appt_start_time: Date | null;
      appt_end_time: Date | null;
      appt_status: string | null;
      dentist_name: string | null;
    }>(sql`
      SELECT
        tp.id AS proc_id,
        tp.treatment_plan_id,
        tp.dentist_id,
        tp.name,
        tp.tooth_number,
        tp.teeth_data,
        tp.description,
        tp.cost,
        tp.status,
        tp.step_order,
        tp.scheduled_at,
        tp.notes,
        tp.created_at,
        tp.updated_at,
        COALESCE(pd_agg.total_paid, 0)::integer AS paid_amount,
        a.id AS appt_id,
        a.start_time AS appt_start_time,
        a.end_time AS appt_end_time,
        a.status AS appt_status,
        u.name AS dentist_name
      FROM treatment_procedure tp
      LEFT JOIN (
        SELECT procedure_id, SUM(amount) AS total_paid
        FROM payment_distribution
        GROUP BY procedure_id
      ) pd_agg ON pd_agg.procedure_id = tp.id
      LEFT JOIN appointment a ON a.procedure_id = tp.id
      LEFT JOIN dentist d ON d.id = tp.dentist_id
      LEFT JOIN "user" u ON u.id = d.user_id
      WHERE tp.treatment_plan_id = ${treatmentPlanId}
      ORDER BY tp.step_order ASC
    `),
  ]);

  const row = planData[0];
  if (!row) {
    throw new NotFoundException('Treatment plan not found');
  }

  const readOnlyReasons = getTreatmentPlanReadOnlyReasons(
    row.treatmentPlan.branchId,
    row.branch?.isActive
  );

  const proceduresWithAppointments = procedureRows.map((proc) => ({
    id: proc.proc_id,
    treatmentPlanId: proc.treatment_plan_id,
    dentistId: proc.dentist_id,
    name: proc.name,
    toothNumber: proc.tooth_number,
    teethData: proc.teeth_data,
    description: proc.description,
    cost: proc.cost,
    status: proc.status,
    stepOrder: proc.step_order,
    scheduledAt: proc.scheduled_at,
    notes: proc.notes,
    createdAt: proc.created_at,
    updatedAt: proc.updated_at,
    dentistName: proc.dentist_name ?? null,
    paidAmount: Number(proc.paid_amount),
    appointment: proc.appt_id
      ? {
          id: proc.appt_id,
          startTime: proc.appt_start_time!,
          endTime: proc.appt_end_time!,
          status: proc.appt_status as AppointmentStatus,
        }
      : null,
  }));

  return {
    ...row.treatmentPlan,
    totalPaid: Number(row.totalPaid),
    patient: row.patient,
    dentist: {
      id: row.dentist.id,
      user: row.user,
    },
    procedures: proceduresWithAppointments,
    invoice: row.linkedInvoiceId
      ? {
          id: row.linkedInvoiceId,
          invoiceNumber: row.linkedInvoiceNumber!,
          status: row.linkedInvoiceStatus!,
        }
      : null,
    isReadOnly: readOnlyReasons.length > 0,
    readOnlyReasons,
  };
};

type DbOrTx = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

export const calculateProceduresTotalCost = async (
  db: DbOrTx,
  treatmentPlanId: string
): Promise<number> => {
  const [result] = await db
    .select({
      totalCost: sql<number>`COALESCE(SUM(${treatmentProcedure.cost}), 0)::integer`.as(
        'total_cost'
      ),
    })
    .from(treatmentProcedure)
    .where(eq(treatmentProcedure.treatmentPlanId, treatmentPlanId));

  return Number(result?.totalCost ?? 0);
};

export const recalculateAndUpdateEstimatedCost = async (
  db: DbOrTx,
  treatmentPlanId: string
): Promise<number> => {
  const newEstimatedCost = await calculateProceduresTotalCost(db, treatmentPlanId);

  await db
    .update(treatmentPlan)
    .set({ estimatedCost: newEstimatedCost })
    .where(eq(treatmentPlan.id, treatmentPlanId));

  return newEstimatedCost;
};

export const syncLinkedInvoicesTotalAmount = async (
  db: DbOrTx,
  treatmentPlanId: string,
  newTotalAmount: number
): Promise<void> => {
  const updatableStatuses = ['draft', 'pending', 'partial'] as const;

  await db
    .update(invoice)
    .set({ totalAmount: newTotalAmount })
    .where(
      and(eq(invoice.treatmentPlanId, treatmentPlanId), inArray(invoice.status, updatableStatuses))
    );
};
