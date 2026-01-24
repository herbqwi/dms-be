import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { getOrganizationId } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import { getTreasuryBalanceRoute, getTreasurySummaryRoute } from './treasury.openapi';
import { TreasuryService } from './treasury.service';

export const treasuryRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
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
