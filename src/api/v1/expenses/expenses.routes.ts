import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  createExpenseRoute,
  deleteExpenseRoute,
  getExpenseRoute,
  getExpensesRoute,
} from './expenses.openapi';
import { ExpensesService } from './expenses.service';

export const expensesRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const expensesService = new ExpensesService(db);

  app.use('*', requireAuth);

  app.openapi(getExpensesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.EXPENSES_READ);
    const { page, limit, ...query } = c.req.valid('query');
    const expenses = await expensesService.getExpenses(organizationId, page, limit, query);
    return c.json(expenses, 200);
  });

  app.openapi(getExpenseRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.EXPENSES_READ);
    const params = c.req.valid('param');
    const expenseId = requireParam(params, 'expenseId');
    const expense = await expensesService.getExpense(organizationId, expenseId);
    return c.json(expense, 200);
  });

  app.openapi(createExpenseRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.EXPENSES_CREATE);
    const input = c.req.valid('json');
    const expense = await expensesService.createExpense(organizationId, input);
    return c.json(expense, 201);
  });

  app.openapi(deleteExpenseRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.EXPENSES_DELETE);
    const params = c.req.valid('param');
    const expenseId = requireParam(params, 'expenseId');
    await expensesService.deleteExpense(organizationId, expenseId);
    return c.body(null, 204);
  });

  return app;
};
