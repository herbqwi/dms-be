import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { dentist } from './dentists.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { patient } from './patients.schema';
import { treatmentPlan, treatmentProcedure } from './treatment-plans.schema';

export const invoiceStatusEnum = pgEnum('invoice_status', [
  'draft',
  'pending',
  'partial',
  'paid',
  'overdue',
  'cancelled',
]);

export const invoice = pgTable(
  'invoice',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    invoiceNumber: text('invoice_number').notNull(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patient.id, { onDelete: 'cascade' }),
    treatmentPlanId: uuid('treatment_plan_id').references(() => treatmentPlan.id, {
      onDelete: 'set null',
    }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    totalAmount: integer('total_amount').notNull().default(0),
    paidAmount: integer('paid_amount').notNull().default(0),
    status: invoiceStatusEnum('status').notNull().default('pending'),
    dueDate: timestamp('due_date', { withTimezone: true }),
    notes: text('notes'),
    ...timestamps,
  },
  (table) => [
    index('invoice_organization_idx').on(table.organizationId),
    index('invoice_patient_idx').on(table.patientId),
    index('invoice_treatment_plan_idx').on(table.treatmentPlanId),
    index('invoice_status_idx').on(table.status),
    index('invoice_number_idx').on(table.invoiceNumber),
  ]
);

export const payment = pgTable(
  'payment',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoice.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    paymentNumber: integer('payment_number').notNull(),
    amount: integer('amount').notNull(),
    paymentMethod: text('payment_method'),
    reference: text('reference'),
    notes: text('notes'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (table) => [
    index('payment_invoice_idx').on(table.invoiceId),
    index('payment_organization_idx').on(table.organizationId),
    index('payment_received_at_idx').on(table.receivedAt),
  ]
);

export const paymentDistribution = pgTable(
  'payment_distribution',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payment.id, { onDelete: 'cascade' }),
    dentistId: uuid('dentist_id')
      .notNull()
      .references(() => dentist.id, { onDelete: 'cascade' }),
    procedureId: uuid('procedure_id').references(() => treatmentProcedure.id, { onDelete: 'set null' }),
    amount: integer('amount').notNull(),
    commissionRate: integer('commission_rate').notNull(),
    dentistShare: integer('dentist_share').notNull(),
    clinicShare: integer('clinic_share').notNull(),
    ...timestamps,
  },
  (table) => [
    index('payment_distribution_payment_idx').on(table.paymentId),
    index('payment_distribution_dentist_idx').on(table.dentistId),
  ]
);

export type Invoice = typeof invoice.$inferSelect;
export type NewInvoice = typeof invoice.$inferInsert;
export type InvoiceStatus = (typeof invoiceStatusEnum.enumValues)[number];

export type Payment = typeof payment.$inferSelect;
export type NewPayment = typeof payment.$inferInsert;

export type PaymentDistribution = typeof paymentDistribution.$inferSelect;
export type NewPaymentDistribution = typeof paymentDistribution.$inferInsert;
