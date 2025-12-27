import { eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, patient, user } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import type { AppointmentResponse } from './appointments.schema';

export { ensureOrganizationAccess };

export const checkAppointmentAccess = createAccessChecker(
  'Appointment',
  async (db, appointmentId) =>
    db.query.appointment.findFirst({
      where: (a, { eq }) => eq(a.id, appointmentId),
      columns: { id: true, organizationId: true },
    })
);

export const fetchAppointmentWithRelations = async (
  db: Database,
  appointmentId: string
): Promise<AppointmentResponse> => {
  const [result] = await db
    .select({
      appointment,
      patient: {
        id: patient.id,
        firstName: patient.firstName,
        lastName: patient.lastName,
        photoUrl: patient.photoUrl,
      },
      dentist: {
        id: dentist.id,
        userId: dentist.userId,
        specialization: dentist.specialization,
      },
      user: {
        id: user.id,
        name: user.name,
        image: user.image,
      },
    })
    .from(appointment)
    .innerJoin(patient, eq(appointment.patientId, patient.id))
    .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
    .innerJoin(user, eq(dentist.userId, user.id))
    .where(eq(appointment.id, appointmentId))
    .limit(1);

  if (!result) {
    throw new NotFoundException('Appointment not found');
  }

  return {
    ...result.appointment,
    patient: result.patient,
    dentist: {
      ...result.dentist,
      user: result.user,
    },
  };
};
