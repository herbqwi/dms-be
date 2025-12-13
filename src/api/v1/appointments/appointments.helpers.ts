import { ERROR_MESSAGES } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '../../../lib/exceptions';

export const ensureOrganizationAccess = (activeOrganizationId: string | null): string => {
  if (!activeOrganizationId) {
    throw new BadRequestException(ERROR_MESSAGES.NO_ACTIVE_ORGANIZATION);
  }
  return activeOrganizationId;
};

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
