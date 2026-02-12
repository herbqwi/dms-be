import { eq, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  appointment,
  dentist,
  invoice,
  member,
  patient,
  payment,
  toothTreatment,
  treatment,
  user,
  visit,
} from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import { toDecimalString } from '../../../lib/money';
import type {
  InvoiceAppointmentResponse,
  InvoiceResponse,
  InvoiceTreatmentResponse,
} from './invoices.schema';

export { ensureOrganizationAccess };

export const computedPaidAmount = sql<number>`COALESCE((
  SELECT SUM(${payment.amount})
  FROM ${payment}
  WHERE ${payment.invoiceId} = ${invoice.id}
), 0)::integer`.as('paid_amount');

export const checkInvoiceAccess = createAccessChecker('Invoice', async (db, invoiceId) =>
  db.query.invoice.findFirst({
    where: (i, { eq }) => eq(i.id, invoiceId),
    columns: { id: true, organizationId: true },
  })
);

export const checkPaymentAccess = async (
  db: Database,
  paymentId: string,
  invoiceId: string
): Promise<void> => {
  const existingPayment = await db.query.payment.findFirst({
    where: (payments, { eq, and }) =>
      and(eq(payments.id, paymentId), eq(payments.invoiceId, invoiceId)),
    columns: { id: true },
  });

  if (!existingPayment) {
    throw new NotFoundException('Payment not found');
  }
};

export const generateInvoiceNumber = (organizationId: string): string => {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  const orgPrefix = organizationId.substring(0, 4).toUpperCase();
  return `INV-${orgPrefix}-${timestamp}-${random}`;
};

export const fetchInvoiceWithRelations = async (
  db: Database,
  invoiceId: string,
  includePayments = true,
  includeAppointments = true
): Promise<InvoiceResponse> => {
  const [invoiceData, payments, appointmentsData, treatmentsData] = await Promise.all([
    db
      .select({
        invoice: invoice,
        patient: {
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          address: patient.address,
        },
        visit: {
          id: visit.id,
          title: visit.title,
        },
      })
      .from(invoice)
      .innerJoin(patient, eq(invoice.patientId, patient.id))
      .leftJoin(visit, eq(invoice.visitId, visit.id))
      .where(eq(invoice.id, invoiceId))
      .limit(1),
    includePayments
      ? db.query.payment.findMany({
          where: (p, { eq }) => eq(p.invoiceId, invoiceId),
          orderBy: (p, { desc }) => [desc(p.receivedAt)],
        })
      : Promise.resolve([]),
    includeAppointments
      ? db.execute<{
          id: string;
          title: string;
          start_time: Date;
          end_time: Date;
          dentist_name: string;
          total_duration_minutes: number;
        }>(sql`
          SELECT
            a.id,
            a.title,
            a.start_time,
            a.end_time,
            u.name AS dentist_name,
            COALESCE((SUM(EXTRACT(EPOCH FROM (a.end_time - a.start_time)) / 60) OVER ())::integer, 0) AS total_duration_minutes
          FROM ${appointment} a
          INNER JOIN ${dentist} d ON d.id = a.dentist_id
          INNER JOIN ${member} m ON m.id = d.member_id
          INNER JOIN ${user} u ON u.id = m.user_id
          INNER JOIN ${invoice} i ON i.visit_id = a.visit_id
          WHERE i.id = ${invoiceId} AND i.visit_id IS NOT NULL
          ORDER BY a.start_time DESC
        `)
      : Promise.resolve([]),
    db
      .select({
        id: toothTreatment.id,
        treatmentName: treatment.name,
        toothNumber: toothTreatment.toothNumber,
        priceOverride: toothTreatment.priceOverride,
        catalogPrice: treatment.price,
      })
      .from(toothTreatment)
      .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
      .innerJoin(invoice, eq(invoice.visitId, toothTreatment.visitId))
      .where(eq(invoice.id, invoiceId)),
  ]);

  const row = invoiceData[0];
  if (!row) {
    throw new NotFoundException('Invoice not found');
  }

  const appointments: InvoiceAppointmentResponse[] | undefined =
    appointmentsData.length > 0
      ? appointmentsData.map((apt) => ({
          id: apt.id,
          title: apt.title,
          startTime: apt.start_time,
          endTime: apt.end_time,
          dentistName: apt.dentist_name,
        }))
      : undefined;

  const totalDurationMinutes: number | undefined =
    appointmentsData.length > 0 ? Number(appointmentsData[0]!.total_duration_minutes) : undefined;

  const treatments: InvoiceTreatmentResponse[] | undefined =
    treatmentsData.length > 0
      ? treatmentsData.map((t) => ({
          id: t.id,
          treatmentName: t.treatmentName,
          toothNumber: t.toothNumber,
          effectivePrice: t.priceOverride ?? t.catalogPrice,
        }))
      : undefined;

  const paidAmount = toDecimalString(payments.reduce((sum, p) => sum + parseFloat(p.amount), 0));

  return {
    ...row.invoice,
    paidAmount,
    balance: toDecimalString(Number(row.invoice.totalAmount) - Number(paidAmount)),
    patient: row.patient,
    visit: row.visit,
    payments: payments.map((p) => ({
      ...p,
      paymentMethod: p.paymentMethod || 'other',
    })),
    appointments,
    treatments,
    totalDurationMinutes,
  };
};
