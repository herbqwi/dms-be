import type { Database } from '../../../db';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';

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
