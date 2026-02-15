import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { getOrganizationId } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  getCashFlowRoute,
  getDashboardInitRoute,
  getKpiStatsRoute,
  getPopularTreatmentsRoute,
  getSalesStatsRoute,
  getStockOverviewRoute,
  getVisitorStatsRoute,
} from './dashboard.openapi';
import { DashboardService } from './dashboard.service';

export const dashboardRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const dashboardService = new DashboardService(db);

  app.use('*', requireAuth);

  app.openapi(getKpiStatsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';

    const stats = await dashboardService.getKpiStats(organizationId, userId);

    return c.json(stats, 200);
  });

  app.openapi(getPopularTreatmentsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';

    const treatments = await dashboardService.getPopularTreatments(organizationId, userId);

    return c.json(treatments, 200);
  });

  app.openapi(getVisitorStatsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';
    const { days } = c.req.valid('query');

    const stats = await dashboardService.getVisitorStats(organizationId, userId, days);

    return c.json(stats, 200);
  });

  app.openapi(getCashFlowRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';
    const { period } = c.req.valid('query');

    const cashFlow = await dashboardService.getCashFlow(organizationId, userId, period);

    return c.json(cashFlow, 200);
  });

  app.openapi(getSalesStatsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';

    const salesStats = await dashboardService.getSalesStats(organizationId, userId);

    return c.json(salesStats, 200);
  });

  app.openapi(getStockOverviewRoute, async (c) => {
    const organizationId = getOrganizationId(c);

    const overview = await dashboardService.getStockOverview(organizationId);

    return c.json(overview, 200);
  });

  app.openapi(getDashboardInitRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';

    const initData = await dashboardService.getDashboardInit(organizationId, userId);

    return c.json(initData, 200);
  });

  return app;
};
