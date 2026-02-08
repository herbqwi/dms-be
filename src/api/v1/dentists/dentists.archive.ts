import { and, eq, sql } from 'drizzle-orm';

import { dentist, patient } from '../../../db/schema';
import { deleteFutureAppointmentsForDentist } from '../../../lib/appointment-archival';

interface DentistArchiveExecutor {
  update: (...args: any[]) => any;
  delete: (...args: any[]) => any;
}

export const archiveDentistProfile = async (
  db: DentistArchiveExecutor,
  organizationId: string,
  dentistId: string
): Promise<void> => {
  await deleteFutureAppointmentsForDentist(db, organizationId, dentistId);

  await db
    .update(dentist)
    .set({ deletedAt: sql`NOW()` })
    .where(
      and(
        eq(dentist.id, dentistId),
        sql`${dentist.memberId} IN (SELECT id FROM member WHERE organization_id = ${organizationId})`
      )
    );

  await db
    .update(patient)
    .set({ primaryDentistId: null })
    .where(
      and(
        eq(patient.organizationId, organizationId),
        eq(patient.primaryDentistId, dentistId),
        eq(patient.isActive, true)
      )
    );
};
