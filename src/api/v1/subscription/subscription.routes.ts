import { OpenAPIHono } from '@hono/zod-openapi';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { getSubscriptionCache, withOrganizationAndPermission } from '../../../lib/route-helpers';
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
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.SUBSCRIPTION_READ);
    const subscriptionCache = getSubscriptionCache(c);

    const subscription = await subscriptionService.getSubscription(
      organizationId,
      subscriptionCache
    );

    return c.json(subscription, 200);
  });

  app.openapi(getSubscriptionUsageRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.SUBSCRIPTION_READ);
    const subscriptionCache = getSubscriptionCache(c);

    const usage = await subscriptionService.getUsage(organizationId, subscriptionCache);

    return c.json(usage, 200);
  });

  app.openapi(getPlansRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.SUBSCRIPTION_READ);
    const subscriptionCache = getSubscriptionCache(c);

    const plans = await subscriptionService.getPlans(organizationId, subscriptionCache);

    return c.json(plans, 200);
  });

  return app;
};
