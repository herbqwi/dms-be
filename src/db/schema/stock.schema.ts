import { index, integer, pgEnum, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { branch } from './branches.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { treatmentProcedure } from './treatment-plans.schema';

export const stockStatusEnum = pgEnum('stock_status', ['in_stock', 'low_stock', 'out_of_stock']);

/**
 * Stock Item - Organization-level catalog of inventory items
 */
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
    assetValue: integer('asset_value').notNull().default(0), // in cents
    ...timestamps,
  },
  (table) => [
    index('stock_item_organization_idx').on(table.organizationId),
    index('stock_item_category_idx').on(table.category),
    index('stock_item_vendor_idx').on(table.vendor),
    index('stock_item_name_idx').on(table.name),
  ]
);

/**
 * Branch Stock - Tracks quantity of stock items per branch
 * Status is computed: quantity=0 → out_of_stock, quantity<=threshold → low_stock, else in_stock
 */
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
    lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
    ...timestamps,
  },
  (table) => [
    index('branch_stock_item_idx').on(table.stockItemId),
    index('branch_stock_branch_idx').on(table.branchId),
    unique('branch_stock_item_branch_unique').on(table.stockItemId, table.branchId),
  ]
);

/**
 * Procedure Stock Item - Junction table linking treatment procedures to stock items
 * Tracks which stock items (and quantities) are used in each procedure
 */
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

// Type exports
export type StockItem = typeof stockItem.$inferSelect;
export type NewStockItem = typeof stockItem.$inferInsert;
export type StockStatus = (typeof stockStatusEnum.enumValues)[number];

export type BranchStock = typeof branchStock.$inferSelect;
export type NewBranchStock = typeof branchStock.$inferInsert;

export type ProcedureStockItem = typeof procedureStockItem.$inferSelect;
export type NewProcedureStockItem = typeof procedureStockItem.$inferInsert;
