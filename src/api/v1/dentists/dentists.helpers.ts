import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';

export { ensureOrganizationAccess };

export const checkDentistAccess = createAccessChecker('Dentist', async (db, dentistId) =>
  db.query.dentist.findFirst({
    where: (d, { eq }) => eq(d.id, dentistId),
    columns: { id: true, organizationId: true },
  })
);
