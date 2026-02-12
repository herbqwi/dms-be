import { and, eq, inArray, sql } from 'drizzle-orm';

import { visit } from '../db/schema';

interface VisitArchivalExecutor {
  delete: (...args: any[]) => any;
  update: (...args: any[]) => any;
}

const isFutureVisitCondition = sql`(${visit.scheduledAt} IS NOT NULL AND ${visit.scheduledAt} > NOW())`;

export const cancelFutureVisitsForDentist = async (
  db: VisitArchivalExecutor,
  organizationId: string,
  dentistId: string
): Promise<void> => {
  await db
    .update(visit)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(visit.organizationId, organizationId),
        eq(visit.dentistId, dentistId),
        isFutureVisitCondition,
        inArray(visit.status, ['draft', 'scheduled', 'confirmed'])
      )
    );
};

export const cancelFutureVisitsForPatient = async (
  db: VisitArchivalExecutor,
  organizationId: string,
  patientId: string
): Promise<void> => {
  await db
    .update(visit)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(visit.organizationId, organizationId),
        eq(visit.patientId, patientId),
        isFutureVisitCondition,
        inArray(visit.status, ['draft', 'scheduled', 'confirmed'])
      )
    );
};
