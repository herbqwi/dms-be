import { and, eq, gt, lt, ne, or } from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, patient, user } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { ConflictException, NotFoundException } from '../../../lib/exceptions';
import type { AppointmentResponse } from './appointments.schema';

export { ensureOrganizationAccess };

const NON_CONFLICTING_STATUSES = ['cancelled', 'no_show'] as const;

export interface ConflictCheckParams {
  dentistId: string;
  patientId: string;
  startTime: Date;
  endTime: Date;
  excludeAppointmentId?: string;
}

export const checkAppointmentConflicts = async (
  db: Database,
  organizationId: string,
  params: ConflictCheckParams
): Promise<void> => {
  const { dentistId, patientId, startTime, endTime, excludeAppointmentId } = params;

  const baseConditions = [
    eq(appointment.organizationId, organizationId),
    lt(appointment.startTime, endTime),
    gt(appointment.endTime, startTime),
  ];

  if (excludeAppointmentId) {
    baseConditions.push(ne(appointment.id, excludeAppointmentId));
  }

  const conflicts = await db
    .select({
      id: appointment.id,
      dentistId: appointment.dentistId,
      patientId: appointment.patientId,
      status: appointment.status,
    })
    .from(appointment)
    .where(
      and(
        ...baseConditions,
        or(eq(appointment.dentistId, dentistId), eq(appointment.patientId, patientId))
      )
    );

  const activeConflicts = conflicts.filter(
    (c) => !NON_CONFLICTING_STATUSES.includes(c.status as (typeof NON_CONFLICTING_STATUSES)[number])
  );

  if (activeConflicts.length === 0) {
    return;
  }

  const dentistConflict = activeConflicts.find((c) => c.dentistId === dentistId);
  const patientConflict = activeConflicts.find((c) => c.patientId === patientId);

  if (dentistConflict && patientConflict && dentistConflict.id === patientConflict.id) {
    throw new ConflictException(
      'This time slot conflicts with an existing appointment for both the dentist and patient',
      'APPOINTMENT_CONFLICT'
    );
  }

  if (dentistConflict) {
    throw new ConflictException(
      'The dentist already has an appointment during this time',
      'DENTIST_CONFLICT'
    );
  }

  if (patientConflict) {
    throw new ConflictException(
      'The patient already has an appointment during this time',
      'PATIENT_CONFLICT'
    );
  }
};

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

  let invoiceData: { id: string; status: string } | null = null;

  if (result.appointment.treatmentPlanId) {
    const relatedInvoice = await db.query.invoice.findFirst({
      where: (inv, { eq }) => eq(inv.treatmentPlanId, result.appointment.treatmentPlanId!),
      columns: { id: true, status: true },
      orderBy: (inv, { desc }) => [desc(inv.createdAt)],
    });

    if (relatedInvoice) {
      invoiceData = relatedInvoice;
    }
  }

  return {
    ...result.appointment,
    patient: result.patient,
    dentist: {
      ...result.dentist,
      user: result.user,
    },
    invoiceId: invoiceData?.id ?? null,
    invoiceStatus: (invoiceData?.status as AppointmentResponse['invoiceStatus']) ?? null,
  };
};
