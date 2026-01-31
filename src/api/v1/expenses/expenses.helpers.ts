import { eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { expense } from '../../../db/schema';
import { createAccessChecker } from '../../../lib/access-control';

export { ensureOrganizationAccess } from '../../../lib/access-control';

export const checkExpenseAccess = createAccessChecker('Expense', async (db: Database, expenseId: string) => {
  return db.query.expense.findFirst({
    where: eq(expense.id, expenseId),
    columns: { id: true, organizationId: true },
  });
});
