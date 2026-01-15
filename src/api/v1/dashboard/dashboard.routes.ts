import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { getOrganizationId } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  getCashFlowRoute,
  getKpiStatsRoute,
  getPopularTreatmentsRoute,
  getSalesStatsRoute,
  getVisitorStatsRoute,
} from './dashboard.openapi';
import { DashboardService } from './dashboard.service';

export const dashboardRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const dashboardService = new DashboardService(db);

  app.use('*', requireAuth);

  app.openapi(getKpiStatsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';
    const userRole = c.get('userRole');

    const stats = await dashboardService.getKpiStats(organizationId, userId, userRole);

    return c.json(stats, 200);
  });

  app.openapi(getPopularTreatmentsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';
    const userRole = c.get('userRole');

    const treatments = await dashboardService.getPopularTreatments(organizationId, userId, userRole);

    return c.json(treatments, 200);
  });

  app.openapi(getVisitorStatsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';
    const userRole = c.get('userRole');
    const { days } = c.req.valid('query');

    const stats = await dashboardService.getVisitorStats(organizationId, userId, userRole, days);

    return c.json(stats, 200);
  });

  app.openapi(getCashFlowRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const { period } = c.req.valid('query');

    const cashFlow = await dashboardService.getCashFlow(organizationId, period);

    return c.json(cashFlow, 200);
  });

  app.openapi(getSalesStatsRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const user = c.get('user');
    const userId = user?.id ?? '';
    const userRole = c.get('userRole');

    const salesStats = await dashboardService.getSalesStats(organizationId, userId, userRole);

    return c.json(salesStats, 200);
  });

  return app;
};
