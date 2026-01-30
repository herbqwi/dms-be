import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam } from '../../../lib/route-helpers';
import { requireSuperAdmin } from '../../../middlewares/auth';
import {
  changeSubscriptionRoute,
  deleteUserRoute,
  getClinicsRoute,
  getPaymentsRoute,
  getStatsRoute,
  getUserChartRoute,
  getUsersRoute,
  toggleSuperAdminRoute,
} from './super-admin.openapi';
import { SuperAdminService } from './super-admin.service';

export const superAdminRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const superAdminService = new SuperAdminService(db);

  app.use('*', requireSuperAdmin);

  app.openapi(getStatsRoute, async (c) => {
    const stats = await superAdminService.getStats();
    return c.json(stats, 200);
  });

  app.openapi(getUserChartRoute, async (c) => {
    const { period } = c.req.valid('query');
    const chartData = await superAdminService.getUserChart(period);
    return c.json(chartData, 200);
  });

  app.openapi(getUsersRoute, async (c) => {
    const query = c.req.valid('query');
    const users = await superAdminService.getUsers(query);
    return c.json(users, 200);
  });

  app.openapi(deleteUserRoute, async (c) => {
    const params = c.req.valid('param');
    const userId = requireParam(params, 'userId');
    await superAdminService.deleteUser(userId);
    return c.body(null, 204);
  });

  app.openapi(toggleSuperAdminRoute, async (c) => {
    const params = c.req.valid('param');
    const userId = requireParam(params, 'userId');
    const currentUser = c.get('user');
    const result = await superAdminService.toggleSuperAdmin(userId, currentUser?.id ?? '');
    return c.json(result, 200);
  });

  app.openapi(getClinicsRoute, async (c) => {
    const query = c.req.valid('query');
    const clinics = await superAdminService.getClinics(query);
    return c.json(clinics, 200);
  });

  app.openapi(changeSubscriptionRoute, async (c) => {
    const params = c.req.valid('param');
    const clinicId = requireParam(params, 'clinicId');
    const input = c.req.valid('json');
    const result = await superAdminService.changeSubscription(clinicId, input);
    return c.json(result, 200);
  });

  app.openapi(getPaymentsRoute, async (c) => {
    const query = c.req.valid('query');
    const payments = await superAdminService.getPayments(query);
    return c.json(payments, 200);
  });

  return app;
};
