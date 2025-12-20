import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';

export { ensureOrganizationAccess };

export const checkAppointmentAccess = createAccessChecker(
  'Appointment',
  async (db, appointmentId) =>
    db.query.appointment.findFirst({
      where: (a, { eq }) => eq(a.id, appointmentId),
      columns: { id: true, organizationId: true },
    })
);
