import { OpenAPIHono } from '@hono/zod-openapi';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { getSubscriptionCache, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  createBranchRoute,
  deleteBranchRoute,
  getBranchesRoute,
  getBranchRoute,
  updateBranchRoute,
} from './branches.openapi';
import { BranchesService } from './branches.service';

export const branchesRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const branchesService = new BranchesService(db);

  app.use('*', requireAuth);

  app.openapi(createBranchRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.BRANCHES_CREATE);
    const subscriptionCache = getSubscriptionCache(c);
    const input = c.req.valid('json');

    const branch = await branchesService.createBranch(organizationId, input, subscriptionCache);

    return c.json(branch, 201);
  });

  app.openapi(getBranchesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.BRANCHES_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const branches = await branchesService.getBranches(organizationId, page, limit, query);

    return c.json(branches, 200);
  });

  app.openapi(getBranchRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.BRANCHES_READ);
    const { branchId } = c.req.valid('param');

    const branch = await branchesService.getBranch(organizationId, branchId);

    return c.json(branch, 200);
  });

  app.openapi(updateBranchRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.BRANCHES_UPDATE);
    const { branchId } = c.req.valid('param');
    const input = c.req.valid('json');

    const branch = await branchesService.updateBranch(organizationId, branchId, input);

    return c.json(branch, 200);
  });

  app.openapi(deleteBranchRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.BRANCHES_DELETE);
    const { branchId } = c.req.valid('param');

    await branchesService.deleteBranch(organizationId, branchId);

    return c.body(null, 204);
  });

  return app;
};
