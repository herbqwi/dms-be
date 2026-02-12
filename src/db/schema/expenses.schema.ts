import { sql } from 'drizzle-orm';
import { check, index, integer, numeric, pgEnum, pgTable, text, uuid } from 'drizzle-orm/pg-core';

import { branch } from './branches.schema';
import { timestamps } from './helpers';
import { organization } from './organization.schema';
import { stockItem } from './stock.schema';

export const expenseCategoryEnum = pgEnum('expense_category', ['stock_purchase', 'other']);

export const expense = pgTable(
  'expense',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').references(() => branch.id, { onDelete: 'set null' }),
    category: expenseCategoryEnum('category').notNull().default('other'),
    totalAmount: numeric('total_amount', { precision: 30, scale: 12 }).notNull(),
    notes: text('notes'),
    ...timestamps,
  },
  (table) => [
    index('expense_org_created_at_idx').on(table.organizationId, table.createdAt),
    index('expense_org_category_idx').on(table.organizationId, table.category),
    index('expense_org_branch_idx').on(table.organizationId, table.branchId),
    check('expense_total_amount_check', sql`${table.totalAmount} >= 0`),
  ]
);

export const expenseItem = pgTable(
  'expense_item',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    expenseId: uuid('expense_id')
      .notNull()
      .references(() => expense.id, { onDelete: 'cascade' }),
    stockItemId: uuid('stock_item_id')
      .notNull()
      .references(() => stockItem.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    unitPrice: numeric('unit_price', { precision: 30, scale: 12 }).notNull(),
    totalPrice: numeric('total_price', { precision: 30, scale: 12 }).notNull(),
    ...timestamps,
  },
  (table) => [
    index('expense_item_expense_idx').on(table.expenseId),
    index('expense_item_stock_idx').on(table.stockItemId),
    check('expense_item_quantity_check', sql`${table.quantity} > 0`),
    check('expense_item_unit_price_check', sql`${table.unitPrice} >= 0`),
    check('expense_item_total_price_check', sql`${table.totalPrice} >= 0`),
  ]
);

export type Expense = typeof expense.$inferSelect;
export type NewExpense = typeof expense.$inferInsert;
export type ExpenseCategory = (typeof expenseCategoryEnum.enumValues)[number];

export type ExpenseItem = typeof expenseItem.$inferSelect;
export type NewExpenseItem = typeof expenseItem.$inferInsert;
