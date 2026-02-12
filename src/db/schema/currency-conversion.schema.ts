import { index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import { organization } from './organization.schema';

export const conversionStatusEnum = pgEnum('conversion_status', [
  'pending',
  'processing',
  'completed',
  'failed',
]);

export const currencyConversionBatch = pgTable(
  'currency_conversion_batch',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    requestedBy: text('requested_by').notNull(),
    fromCurrency: text('from_currency').notNull(),
    toCurrency: text('to_currency').notNull(),
    rate: text('rate').notNull(),
    status: conversionStatusEnum('status').notNull().default('pending'),
    requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    errorMessage: text('error_message'),
    affectedRowCounts: jsonb('affected_row_counts').$type<Record<string, number>>(),
    idempotencyKey: text('idempotency_key'),
    note: text('note'),
  },
  (table) => [
    index('ccb_org_status_idx').on(table.organizationId, table.status),
    index('ccb_org_requested_at_idx').on(table.organizationId, table.requestedAt),
    index('ccb_idempotency_idx').on(table.organizationId, table.idempotencyKey),
  ]
);

export const currencyConversionSnapshot = pgTable(
  'currency_conversion_snapshot',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => currencyConversionBatch.id, { onDelete: 'cascade' }),
    tableName: text('table_name').notNull(),
    rowPk: text('row_pk').notNull(),
    previousRow: jsonb('previous_row').notNull(),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ccs_batch_table_idx').on(table.batchId, table.tableName),
    index('ccs_batch_idx').on(table.batchId),
  ]
);

export type CurrencyConversionBatch = typeof currencyConversionBatch.$inferSelect;
export type NewCurrencyConversionBatch = typeof currencyConversionBatch.$inferInsert;
export type ConversionStatus = (typeof conversionStatusEnum.enumValues)[number];

export type CurrencyConversionSnapshot = typeof currencyConversionSnapshot.$inferSelect;
export type NewCurrencyConversionSnapshot = typeof currencyConversionSnapshot.$inferInsert;
