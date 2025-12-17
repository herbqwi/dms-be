import type { Database } from '../../../db';
import { ForbiddenException, NotFoundException } from '../../../lib/exceptions';
import { ensureOrganizationAccess } from '../../../lib/subscription-limits';

export { ensureOrganizationAccess };

export const checkAppointmentAccess = async (
  db: Database,
  appointmentId: string,
  activeOrganizationId: string | null
): Promise<void> => {
  const organizationId = ensureOrganizationAccess(activeOrganizationId);

  const existingAppointment = await db.query.appointment.findFirst({
    where: (appointments, { eq }) => eq(appointments.id, appointmentId),
    columns: { id: true, organizationId: true },
  });

  if (!existingAppointment) {
    throw new NotFoundException('Appointment not found');
  }

  if (existingAppointment.organizationId !== organizationId) {
    throw new ForbiddenException('You do not have access to this appointment');
  }
};
