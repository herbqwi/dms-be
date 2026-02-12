import { z } from '@hono/zod-openapi';

import { createFilterableQuerySchema } from '../../../lib/filters';
import {
  createPaginatedResponseSchema,
  moneyInputSchema,
  moneyResponseSchema,
  sanitizedString,
  timestampsSchema,
} from '../../../lib/schema-helpers';
import { EXPENSE_FILTER_REGISTRY } from './expenses.helpers';

export const expenseCategoryValues = ['stock_purchase', 'other'] as const;
export type ExpenseCategory = (typeof expenseCategoryValues)[number];

export const expenseItemSchema = z.object({
  id: z.uuid(),
  expenseId: z.uuid(),
  stockItemId: z.uuid(),
  stockItemName: z.string().optional(),
  quantity: z.number().int(),
  unitPrice: moneyResponseSchema,
  totalPrice: moneyResponseSchema,
  ...timestampsSchema,
});

export const expenseResponseSchema = z.object({
  id: z.uuid(),
  organizationId: z.string(),
  branchId: z.uuid().nullish(),
  branchName: z.string().optional(),
  category: z.enum(expenseCategoryValues),
  totalAmount: moneyResponseSchema,
  notes: z.string().nullish(),
  items: z.array(expenseItemSchema).optional(),
  ...timestampsSchema,
});

export const expenseListResponseSchema = createPaginatedResponseSchema(
  expenseResponseSchema.omit({ items: true })
);

export const expenseQuerySchema = createFilterableQuerySchema(EXPENSE_FILTER_REGISTRY).extend({
  category: z.enum(expenseCategoryValues).optional(),
  branchId: z.uuid().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export const createExpenseItemSchema = z.object({
  stockItemId: z.uuid(),
  quantity: z.number().int().min(1),
  unitPrice: moneyInputSchema,
});

export const createExpenseSchema = z.object({
  branchId: z.uuid().optional(),
  category: z.enum(expenseCategoryValues).default('other'),
  totalAmount: moneyInputSchema,
  notes: sanitizedString(0, 500).optional(),
  items: z.array(createExpenseItemSchema).optional(),
});

export type ExpenseItemResponse = z.infer<typeof expenseItemSchema>;
export type ExpenseResponse = z.infer<typeof expenseResponseSchema>;
export type ExpenseQuery = z.infer<typeof expenseQuerySchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type CreateExpenseItemInput = z.infer<typeof createExpenseItemSchema>;
