import { and, eq, getTableColumns, isNull } from 'drizzle-orm';

import type { Database } from '../../../db';
import { dentist, member, user } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import type { DentistResponse } from './dentists.schema';

export { ensureOrganizationAccess };

export const checkDentistAccess = createAccessChecker('Dentist', async (db, dentistId) => {
  const [result] = await db
    .select({
      id: dentist.id,
      organizationId: member.organizationId,
    })
    .from(dentist)
    .innerJoin(member, eq(dentist.memberId, member.id))
    .where(and(eq(dentist.id, dentistId), isNull(dentist.deletedAt)))
    .limit(1);
  return result ?? undefined;
});

export const fetchDentistWithUser = async (
  db: Database,
  dentistId: string
): Promise<DentistResponse> => {
  const dentistColumns = getTableColumns(dentist);
  const [result] = await db
    .select({
      ...dentistColumns,
      userId: member.userId,
      organizationId: member.organizationId,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
      },
    })
    .from(dentist)
    .innerJoin(member, eq(dentist.memberId, member.id))
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(eq(dentist.id, dentistId), isNull(dentist.deletedAt)))
    .limit(1);

  if (!result) {
    throw new NotFoundException('Dentist not found');
  }

  return result;
};
