import type { Database } from '../../../db';
import { ForbiddenException, NotFoundException } from '../../../lib/exceptions';
import { ensureOrganizationAccess } from '../../../lib/subscription-limits';

export { ensureOrganizationAccess };

export const checkDentistAccess = async (
  db: Database,
  dentistId: string,
  activeOrganizationId: string | null
): Promise<void> => {
  const organizationId = ensureOrganizationAccess(activeOrganizationId);

  const existingDentist = await db.query.dentist.findFirst({
    where: (dentists, { eq }) => eq(dentists.id, dentistId),
    columns: { id: true, organizationId: true },
  });

  if (!existingDentist) {
    throw new NotFoundException('Dentist not found');
  }

  if (existingDentist.organizationId !== organizationId) {
    throw new ForbiddenException('You do not have access to this dentist profile');
  }
};
