import { and, eq, sql } from 'drizzle-orm';

import { appointment } from '../db/schema';

interface AppointmentDeleteExecutor {
  delete: (...args: any[]) => any;
}

const isFutureAppointmentCondition = sql`${appointment.startTime} > NOW()`;

export const deleteFutureAppointmentsForDentist = async (
  db: AppointmentDeleteExecutor,
  organizationId: string,
  dentistId: string
): Promise<void> => {
  await db
    .delete(appointment)
    .where(
      and(
        eq(appointment.organizationId, organizationId),
        eq(appointment.dentistId, dentistId),
        isFutureAppointmentCondition
      )
    );
};

export const deleteFutureAppointmentsForPatient = async (
  db: AppointmentDeleteExecutor,
  organizationId: string,
  patientId: string
): Promise<void> => {
  await db
    .delete(appointment)
    .where(
      and(
        eq(appointment.organizationId, organizationId),
        eq(appointment.patientId, patientId),
        isFutureAppointmentCondition
      )
    );
};
