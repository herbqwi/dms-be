import { eq, getTableColumns } from 'drizzle-orm';

import type { Database } from '../../../db';
import { dentist, user } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import type { DentistResponse } from './dentists.schema';

export { ensureOrganizationAccess };

export const checkDentistAccess = createAccessChecker('Dentist', async (db, dentistId) =>
  db.query.dentist.findFirst({
    where: (d, { eq }) => eq(d.id, dentistId),
    columns: { id: true, organizationId: true },
  })
);

export const fetchDentistWithUser = async (
  db: Database,
  dentistId: string
): Promise<DentistResponse> => {
  const [result] = await db
    .select({
      ...getTableColumns(dentist),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
      },
    })
    .from(dentist)
    .innerJoin(user, eq(dentist.userId, user.id))
    .where(eq(dentist.id, dentistId))
    .limit(1);

  if (!result) {
    throw new NotFoundException('Dentist not found');
  }

  return {
    ...result,
    status: 'active' as const,
    invitationId: null,
    invitationEmail: null,
    invitationExpiresAt: null,
    invitationCreatedAt: null,
  };
};
