import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { branch } from './branches.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { treatmentProcedure } from './treatment-plans.schema';

export const stockItem = pgTable(
  'stock_item',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category'),
    imageUrl: text('image_url'),
    sku: text('sku'),
    vendor: text('vendor'),
    description: text('description'),
    tags: text('tags').array(),
    assetValue: integer('asset_value').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
    ...timestamps,
  },
  (table) => [
    index('stock_item_org_category_idx').on(table.organizationId, table.category),
    index('stock_item_org_name_idx').on(table.organizationId, table.name),
    unique('stock_item_org_sku_unique').on(table.organizationId, table.sku),
    check('stock_item_asset_value_check', sql`${table.assetValue} >= 0`),
    check('stock_item_low_stock_threshold_check', sql`${table.lowStockThreshold} >= 0`),
  ]
);

export const branchStock = pgTable(
  'branch_stock',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    stockItemId: uuid('stock_item_id')
      .notNull()
      .references(() => stockItem.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull().default(0),
    ...timestamps,
  },
  (table) => [
    index('branch_stock_branch_idx').on(table.branchId),
    unique('branch_stock_item_branch_unique').on(table.stockItemId, table.branchId),
    check('branch_stock_quantity_check', sql`${table.quantity} >= 0`),
  ]
);

export const procedureStockItem = pgTable(
  'procedure_stock_item',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    procedureId: uuid('procedure_id')
      .notNull()
      .references(() => treatmentProcedure.id, { onDelete: 'cascade' }),
    stockItemId: uuid('stock_item_id')
      .notNull()
      .references(() => stockItem.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branch.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    ...timestamps,
  },
  (table) => [
    index('procedure_stock_item_procedure_idx').on(table.procedureId),
    index('procedure_stock_item_stock_idx').on(table.stockItemId),
    index('procedure_stock_item_branch_idx').on(table.branchId),
  ]
);

export type StockItem = typeof stockItem.$inferSelect;
export type NewStockItem = typeof stockItem.$inferInsert;

export type BranchStock = typeof branchStock.$inferSelect;
export type NewBranchStock = typeof branchStock.$inferInsert;

export type ProcedureStockItem = typeof procedureStockItem.$inferSelect;
export type NewProcedureStockItem = typeof procedureStockItem.$inferInsert;
