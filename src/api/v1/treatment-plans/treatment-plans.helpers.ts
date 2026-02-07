import { and, eq, inArray, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  appointment,
  branch,
  dentist,
  invoice,
  patient,
  paymentDistribution,
  treatmentPlan,
  treatmentProcedure,
  user,
} from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import type { AppointmentStatus } from '../appointments/appointments.schema';
import type {
  TreatmentPlanReadOnlyReason,
  TreatmentPlanResponse,
} from './treatment-plans.schema';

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
        branch: {
          isActive: branch.isActive,
        },
        totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
      })
      .from(treatmentPlan)
      .innerJoin(patient, eq(treatmentPlan.patientId, patient.id))
      .innerJoin(dentist, eq(treatmentPlan.dentistId, dentist.id))
      .innerJoin(user, eq(dentist.userId, user.id))
      .leftJoin(branch, eq(treatmentPlan.branchId, branch.id))
      .leftJoin(invoice, eq(invoice.treatmentPlanId, treatmentPlan.id))
      .where(eq(treatmentPlan.id, treatmentPlanId))
      .groupBy(
        treatmentPlan.id,
        patient.id,
        patient.firstName,
        patient.lastName,
        dentist.id,
        user.id,
        user.name,
        branch.isActive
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
  const readOnlyReasons = getTreatmentPlanReadOnlyReasons(
    row.treatmentPlan.branchId,
    row.branch?.isActive
  );

  const procedureIds = procedures.map((p) => p.id);
  const procedureDentistIds = [
    ...new Set(procedures.map((p) => p.dentistId).filter((id): id is string => id !== null)),
  ];
  const appointmentsMap = new Map<
    string,
    { id: string; startTime: Date; endTime: Date; status: AppointmentStatus }
  >();
  const procedurePaidAmountsMap = new Map<string, number>();
  const dentistNamesMap = new Map<string, string>();

  if (procedureIds.length > 0) {
    const queries: Promise<unknown>[] = [
      db
        .select({
          id: appointment.id,
          procedureId: appointment.procedureId,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          status: appointment.status,
        })
        .from(appointment)
        .where(inArray(appointment.procedureId, procedureIds)),
      db
        .select({
          procedureId: paymentDistribution.procedureId,
          totalPaid: sum(paymentDistribution.amount),
        })
        .from(paymentDistribution)
        .where(inArray(paymentDistribution.procedureId, procedureIds))
        .groupBy(paymentDistribution.procedureId),
    ];

    if (procedureDentistIds.length > 0) {
      queries.push(
        db
          .select({
            dentistId: dentist.id,
            name: user.name,
          })
          .from(dentist)
          .innerJoin(user, eq(dentist.userId, user.id))
          .where(inArray(dentist.id, procedureDentistIds))
      );
    }

    const results = await Promise.all(queries);
    const linkedAppointments = results[0] as {
      id: string;
      procedureId: string | null;
      startTime: Date;
      endTime: Date;
      status: AppointmentStatus;
    }[];
    const paidAmounts = results[1] as { procedureId: string | null; totalPaid: string | null }[];
    const dentistNames = (results[2] ?? []) as { dentistId: string; name: string }[];

    for (const appt of linkedAppointments) {
      if (appt.procedureId) {
        appointmentsMap.set(appt.procedureId, {
          id: appt.id,
          startTime: appt.startTime,
          endTime: appt.endTime,
          status: appt.status,
        });
      }
    }

    for (const dist of paidAmounts) {
      if (dist.procedureId) {
        procedurePaidAmountsMap.set(dist.procedureId, Number(dist.totalPaid) || 0);
      }
    }

    for (const d of dentistNames) {
      dentistNamesMap.set(d.dentistId, d.name);
    }
  }

  const proceduresWithAppointments = procedures.map((proc) => ({
    ...proc,
    dentistName: proc.dentistId ? (dentistNamesMap.get(proc.dentistId) ?? null) : null,
    paidAmount: procedurePaidAmountsMap.get(proc.id) ?? 0,
    appointment: appointmentsMap.get(proc.id) ?? null,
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
    invoice: linkedInvoice ?? null,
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
