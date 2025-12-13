import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { timestamps } from './helpers';
import { organization } from './organization.schema';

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
    patientId: uuid('patient_id').notNull(),
    treatmentPlanId: uuid('treatment_plan_id'),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    totalAmount: integer('total_amount').notNull().default(0),
    paidAmount: integer('paid_amount').notNull().default(0),
    status: invoiceStatusEnum('status').notNull().default('pending'),
    dueDate: timestamp('due_date', { mode: 'date', withTimezone: true }),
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
    amount: integer('amount').notNull(),
    paymentMethod: text('payment_method'),
    reference: text('reference'),
    notes: text('notes'),
    receivedAt: timestamp('received_at', { mode: 'date', withTimezone: true })
      .notNull()
      .defaultNow(),
    ...timestamps,
  },
  (table) => [
    index('payment_invoice_idx').on(table.invoiceId),
    index('payment_received_at_idx').on(table.receivedAt),
  ]
);

export type Invoice = typeof invoice.$inferSelect;
export type NewInvoice = typeof invoice.$inferInsert;
export type InvoiceStatus = (typeof invoiceStatusEnum.enumValues)[number];

export type Payment = typeof payment.$inferSelect;
export type NewPayment = typeof payment.$inferInsert;
