import type { Database } from '../../../db';
import { ForbiddenException, NotFoundException } from '../../../lib/exceptions';
import { ensureOrganizationAccess } from '../../../lib/subscription-limits';

export { ensureOrganizationAccess };

export const checkTreatmentPlanAccess = async (
  db: Database,
  treatmentPlanId: string,
  activeOrganizationId: string | null
): Promise<void> => {
  const organizationId = ensureOrganizationAccess(activeOrganizationId);

  const existingPlan = await db.query.treatmentPlan.findFirst({
    where: (plans, { eq }) => eq(plans.id, treatmentPlanId),
    columns: { id: true, organizationId: true },
  });

  if (!existingPlan) {
    throw new NotFoundException('Treatment plan not found');
  }

  if (existingPlan.organizationId !== organizationId) {
    throw new ForbiddenException('You do not have access to this treatment plan');
  }
};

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
