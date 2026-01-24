import { OpenAPIHono } from '@hono/zod-openapi';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import { getTreasuryBalanceRoute, getTreasurySummaryRoute } from './treasury.openapi';
import { TreasuryService } from './treasury.service';

export const treasuryRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const treasuryService = new TreasuryService(db);

  app.use('*', requireAuth);

  app.openapi(getTreasuryBalanceRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREASURY_READ);
    const query = c.req.valid('query');

    const balance = await treasuryService.getTreasuryBalance(organizationId, query);

    return c.json(balance, 200);
  });

  app.openapi(getTreasurySummaryRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREASURY_READ);
    const query = c.req.valid('query');

    const summary = await treasuryService.getTreasurySummary(organizationId, query);

    return c.json(summary, 200);
  });

  return app;
};
