import { eq, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, invoice, member, patient, user } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import type { AppointmentReadOnlyReason, AppointmentResponse } from './appointments.schema';

export { ensureOrganizationAccess };

export const getAppointmentReadOnlyReasons = (
  dentistDeletedAt: Date | null,
  patientIsActive: boolean
): AppointmentReadOnlyReason[] => {
  const reasons: AppointmentReadOnlyReason[] = [];
  if (dentistDeletedAt) {
    reasons.push('DENTIST_ARCHIVED');
  }
  if (!patientIsActive) {
    reasons.push('PATIENT_ARCHIVED');
  }
  return reasons;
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
  const latestInvoiceSq = db
    .select({
      visitId: invoice.visitId,
      id: invoice.id,
      status: invoice.status,
      rn: sql<number>`ROW_NUMBER() OVER (PARTITION BY ${invoice.visitId} ORDER BY ${invoice.createdAt} DESC)`.as(
        'rn'
      ),
    })
    .from(invoice)
    .as('latest_invoice_sq');

  const [result] = await db
    .select({
      appointment,
      patient: {
        id: patient.id,
        firstName: patient.firstName,
        lastName: patient.lastName,
        photoUrl: patient.photoUrl,
        isActive: patient.isActive,
      },
      dentist: {
        id: dentist.id,
        userId: member.userId,
        specialization: dentist.specialization,
        deletedAt: dentist.deletedAt,
      },
      user: {
        id: user.id,
        name: user.name,
        image: user.image,
      },
      invoiceId: latestInvoiceSq.id,
      invoiceStatus: latestInvoiceSq.status,
    })
    .from(appointment)
    .innerJoin(patient, eq(appointment.patientId, patient.id))
    .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
    .innerJoin(member, eq(dentist.memberId, member.id))
    .innerJoin(user, eq(member.userId, user.id))
    .leftJoin(
      latestInvoiceSq,
      sql`${latestInvoiceSq.visitId} = ${appointment.visitId} AND ${latestInvoiceSq.rn} = 1`
    )
    .where(eq(appointment.id, appointmentId))
    .limit(1);

  if (!result) {
    throw new NotFoundException('Appointment not found');
  }

  const readOnlyReasons = getAppointmentReadOnlyReasons(
    result.dentist.deletedAt,
    result.patient.isActive
  );
  return {
    ...result.appointment,
    patient: {
      id: result.patient.id,
      firstName: result.patient.firstName,
      lastName: result.patient.lastName,
      photoUrl: result.patient.photoUrl,
    },
    dentist: {
      id: result.dentist.id,
      userId: result.dentist.userId,
      specialization: result.dentist.specialization,
      user: result.user,
    },
    invoiceId: result.invoiceId ?? null,
    invoiceStatus: (result.invoiceStatus as AppointmentResponse['invoiceStatus']) ?? null,
    isReadOnly: readOnlyReasons.length > 0,
    readOnlyReasons,
  };
};
