import { eq, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import { invoice, patient, payment, toothTreatment, treatment, visit } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import type { FilterRegistry } from '../../../lib/filters';
import { toDecimalString } from '../../../lib/money';
import type { InvoiceResponse, InvoiceTreatmentResponse } from './invoices.schema';

export { ensureOrganizationAccess };

export const computedPaidAmount = sql<number>`COALESCE((
  SELECT SUM(${payment.amount})
  FROM ${payment}
  WHERE ${payment.invoiceId} = ${invoice.id}
), 0)::integer`.as('paid_amount');

const balanceExpr = sql<number>`(${invoice.totalAmount} - COALESCE((
  SELECT SUM(${payment.amount})
  FROM ${payment}
  WHERE ${payment.invoiceId} = ${invoice.id}
), 0))::integer`;

export const INVOICE_FILTER_REGISTRY: FilterRegistry = {
  invoiceNumber: { type: 'text', column: invoice.invoiceNumber, searchable: true, sortable: true },
  title: { type: 'text', column: invoice.title, searchable: true },
  status: {
    type: 'enum',
    column: invoice.status,
    enumValues: ['draft', 'pending', 'partial', 'paid', 'overdue', 'cancelled'],
    sortable: true,
  },
  totalAmount: { type: 'number', column: invoice.totalAmount, sortable: true },
  balance: { type: 'number', column: balanceExpr, sortable: true },
  patientId: { type: 'uuid', column: invoice.patientId },
  visitId: { type: 'uuid', column: invoice.visitId },
  dueDate: { type: 'date', column: invoice.dueDate },
  createdAt: { type: 'date', column: invoice.createdAt, sortable: true },
  patientName: { type: 'text', column: patient.firstName, searchable: true, sortable: true },
  patientLastName: { type: 'text', column: patient.lastName, searchable: true },
  patientAddress: { type: 'text', column: patient.address, sortable: true },
};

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
  includePayments = true
): Promise<InvoiceResponse> => {
  const [invoiceData, payments, treatmentsData] = await Promise.all([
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
    treatments,
  };
};
