import { eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { expense } from '../../../db/schema';
import { createAccessChecker } from '../../../lib/access-control';
import type { FilterRegistry } from '../../../lib/filters';

export { ensureOrganizationAccess } from '../../../lib/access-control';

export const EXPENSE_FILTER_REGISTRY: FilterRegistry = {
  category: {
    type: 'enum',
    column: expense.category,
    enumValues: ['stock_purchase', 'other'],
    sortable: true,
  },
  totalAmount: { type: 'number', column: expense.totalAmount, sortable: true },
  branchId: { type: 'uuid', column: expense.branchId },
  notes: { type: 'text', column: expense.notes, searchable: true },
  createdAt: { type: 'date', column: expense.createdAt, sortable: true },
};

export const checkExpenseAccess = createAccessChecker(
  'Expense',
  async (db: Database, expenseId: string) => {
    return db.query.expense.findFirst({
      where: eq(expense.id, expenseId),
      columns: { id: true, organizationId: true },
    });
  }
);
