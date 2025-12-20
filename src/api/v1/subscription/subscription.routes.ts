import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  getPlansRoute,
  getSubscriptionRoute,
  getSubscriptionUsageRoute,
} from './subscription.openapi';
import { SubscriptionService } from './subscription.service';

export const subscriptionRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const subscriptionService = new SubscriptionService(db);

  app.use('*', requireAuth);

  app.openapi(getSubscriptionRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const subscriptionCache = c.get('subscriptionCache');

    const subscription = await subscriptionService.getSubscription(
      activeOrganizationId,
      subscriptionCache
    );

    return c.json(subscription, 200);
  });

  app.openapi(getSubscriptionUsageRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const subscriptionCache = c.get('subscriptionCache');

    const usage = await subscriptionService.getUsage(activeOrganizationId, subscriptionCache);

    return c.json(usage, 200);
  });

  app.openapi(getPlansRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const subscriptionCache = c.get('subscriptionCache');

    const plans = await subscriptionService.getPlans(activeOrganizationId, subscriptionCache);

    return c.json(plans, 200);
  });

  return app;
};
