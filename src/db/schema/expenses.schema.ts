import { index, integer, pgEnum, pgTable, text, uuid } from 'drizzle-orm/pg-core';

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
    totalAmount: integer('total_amount').notNull(),
    notes: text('notes'),
    ...timestamps,
  },
  (table) => [
    index('expense_organization_idx').on(table.organizationId),
    index('expense_branch_idx').on(table.branchId),
    index('expense_category_idx').on(table.category),
    index('expense_created_at_idx').on(table.createdAt),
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
    unitPrice: integer('unit_price').notNull(),
    totalPrice: integer('total_price').notNull(),
    ...timestamps,
  },
  (table) => [
    index('expense_item_expense_idx').on(table.expenseId),
    index('expense_item_stock_idx').on(table.stockItemId),
  ]
);

export type Expense = typeof expense.$inferSelect;
export type NewExpense = typeof expense.$inferInsert;
export type ExpenseCategory = (typeof expenseCategoryEnum.enumValues)[number];

export type ExpenseItem = typeof expenseItem.$inferSelect;
export type NewExpenseItem = typeof expenseItem.$inferInsert;
