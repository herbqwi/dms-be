import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

import { branch } from './branches.schema';
import { dentist } from './dentists.schema';
import { monetary, timestamps } from './helpers';
import { organization } from './organization.schema';
import { patient } from './patients.schema';
import { stockItem } from './stock.schema';
import { treatment } from './treatments.schema';

export const visitStatusEnum = pgEnum('visit_status', [
  'draft',
  'scheduled',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
  'no_show',
  'late',
]);

export const visit = pgTable(
  'visit',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    patientId: uuid('patient_id')
      .notNull()
      .references(() => patient.id, { onDelete: 'cascade' }),
    dentistId: uuid('dentist_id')
      .notNull()
      .references(() => dentist.id, { onDelete: 'restrict' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    title: text('title'),
    notes: text('notes'),
    treatmentPriceOverrides: jsonb('treatment_price_overrides')
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    status: visitStatusEnum('status').notNull().default('draft'),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    endTime: timestamp('end_time', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    index('visit_org_patient_idx').on(table.organizationId, table.patientId),
    index('visit_org_status_created_idx').on(table.organizationId, table.status, table.createdAt),
    index('visit_org_dentist_idx').on(table.organizationId, table.dentistId),
    index('visit_patient_created_idx').on(table.patientId, table.createdAt),
    index('visit_branch_idx').on(table.branchId),
  ]
);

export const toothTreatment = pgTable(
  'tooth_treatment',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    visitId: uuid('visit_id')
      .notNull()
      .references(() => visit.id, { onDelete: 'cascade' }),
    toothNumber: integer('tooth_number').notNull(),
    treatmentId: uuid('treatment_id')
      .notNull()
      .references(() => treatment.id, { onDelete: 'cascade' }),
    priceOverride: monetary('price_override'),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [
    index('tooth_treatment_visit_idx').on(table.visitId),
    index('tooth_treatment_org_idx').on(table.organizationId),
    index('tooth_treatment_tooth_idx').on(table.toothNumber),
    index('tooth_treatment_treatment_idx').on(table.treatmentId),
    check(
      'tooth_treatment_tooth_number_check',
      sql`${table.toothNumber} >= 11 AND ${table.toothNumber} <= 48`
    ),
    check(
      'tooth_treatment_price_override_check',
      sql`${table.priceOverride} IS NULL OR ${table.priceOverride} >= 0`
    ),
  ]
);

export type Visit = typeof visit.$inferSelect;
export type NewVisit = typeof visit.$inferInsert;
export type VisitStatus = (typeof visitStatusEnum.enumValues)[number];

export type ToothTreatment = typeof toothTreatment.$inferSelect;
export type NewToothTreatment = typeof toothTreatment.$inferInsert;

export const visitStockItem = pgTable(
  'visit_stock_item',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    visitId: uuid('visit_id')
      .notNull()
      .references(() => visit.id, { onDelete: 'cascade' }),
    stockItemId: uuid('stock_item_id')
      .notNull()
      .references(() => stockItem.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull().default(1),
    unitPrice: monetary('unit_price').notNull(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    ...timestamps,
  },
  (table) => [
    index('visit_stock_item_visit_idx').on(table.visitId),
    index('visit_stock_item_org_idx').on(table.organizationId),
    index('visit_stock_item_stock_idx').on(table.stockItemId),
    unique('visit_stock_item_visit_stock_unique').on(table.visitId, table.stockItemId),
    check('visit_stock_item_quantity_check', sql`${table.quantity} > 0`),
    check('visit_stock_item_unit_price_check', sql`${table.unitPrice} >= 0`),
  ]
);

export type VisitStockItem = typeof visitStockItem.$inferSelect;
export type NewVisitStockItem = typeof visitStockItem.$inferInsert;
