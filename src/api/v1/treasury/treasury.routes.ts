import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { getOrganizationId } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import { getTreasuryBalanceRoute, getTreasurySummaryRoute } from './treasury.openapi';
import { TreasuryService } from './treasury.service';

export const treasuryRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const treasuryService = new TreasuryService(db);

  app.use('*', requireAuth);

  app.openapi(getTreasuryBalanceRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const query = c.req.valid('query');

    const balance = await treasuryService.getBalance(organizationId, query);

    return c.json(balance, 200);
  });

  app.openapi(getTreasurySummaryRoute, async (c) => {
    const organizationId = getOrganizationId(c);
    const query = c.req.valid('query');

    const summary = await treasuryService.getSummary(organizationId, query);

    return c.json(summary, 200);
  });

  return app;
};
