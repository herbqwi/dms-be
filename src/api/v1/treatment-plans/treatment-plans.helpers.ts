import { eq, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import { dentist, invoice, patient, treatmentPlan, user } from '../../../db/schema';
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
  const [planData, procedures] = await Promise.all([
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
        totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)`.as('total_paid'),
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
  };
};
