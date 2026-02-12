import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

import { dentist } from './dentists.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { patient } from './patients.schema';
import { visit } from './visits.schema';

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
    visitId: uuid('visit_id').references(() => visit.id, {
      onDelete: 'set null',
    }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    totalAmount: numeric('total_amount', { precision: 30, scale: 12 }).notNull().default('0'),
    status: invoiceStatusEnum('status').notNull().default('pending'),
    dueDate: timestamp('due_date', { withTimezone: true }),
    notes: text('notes'),
    ...timestamps,
  },
  (table) => [
    index('invoice_org_status_created_idx').on(table.organizationId, table.status, table.createdAt),
    index('invoice_org_patient_idx').on(table.organizationId, table.patientId),
    index('invoice_patient_status_idx').on(table.patientId, table.status),
    index('invoice_visit_idx').on(table.visitId),
    unique('invoice_org_number_unique').on(table.organizationId, table.invoiceNumber),
    check('invoice_total_amount_check', sql`${table.totalAmount} >= 0`),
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
    amount: numeric('amount', { precision: 30, scale: 12 }).notNull(),
    paymentMethod: text('payment_method'),
    reference: text('reference'),
    notes: text('notes'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    ...timestamps,
  },
  (table) => [
    index('payment_invoice_idx').on(table.invoiceId),
    index('payment_org_received_at_idx').on(table.organizationId, table.receivedAt),
    check('payment_amount_check', sql`${table.amount} > 0`),
  ]
);

export const paymentDistribution = pgTable(
  'payment_distribution',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payment.id, { onDelete: 'cascade' }),
    dentistId: uuid('dentist_id').references(() => dentist.id, { onDelete: 'set null' }),
    visitId: uuid('visit_id').references(() => visit.id, {
      onDelete: 'set null',
    }),
    amount: numeric('amount', { precision: 30, scale: 12 }).notNull(),
    commissionRate: integer('commission_rate').notNull(),
    dentistShare: numeric('dentist_share', { precision: 30, scale: 12 }).notNull(),
    clinicShare: numeric('clinic_share', { precision: 30, scale: 12 }).notNull(),
    ...timestamps,
  },
  (table) => [
    index('payment_distribution_payment_idx').on(table.paymentId),
    index('payment_distribution_dentist_idx').on(table.dentistId),
    index('payment_distribution_visit_idx').on(table.visitId),
    check('payment_dist_amount_check', sql`${table.amount} >= 0`),
    check('payment_dist_dentist_share_check', sql`${table.dentistShare} >= 0`),
    check('payment_dist_clinic_share_check', sql`${table.clinicShare} >= 0`),
  ]
);

export type Invoice = typeof invoice.$inferSelect;
export type NewInvoice = typeof invoice.$inferInsert;
export type InvoiceStatus = (typeof invoiceStatusEnum.enumValues)[number];

export type Payment = typeof payment.$inferSelect;
export type NewPayment = typeof payment.$inferInsert;

export type PaymentDistribution = typeof paymentDistribution.$inferSelect;
export type NewPaymentDistribution = typeof paymentDistribution.$inferInsert;
