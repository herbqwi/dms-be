import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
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
    const activeOrganizationId = c.get('activeOrganizationId');
    const subscriptionCache = c.get('subscriptionCache');
    const input = c.req.valid('json');

    const branch = await branchesService.createBranch(
      activeOrganizationId,
      input,
      subscriptionCache
    );

    return c.json(branch, 201);
  });

  app.openapi(getBranchesRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { page, limit, ...query } = c.req.valid('query');

    const branches = await branchesService.getBranches(activeOrganizationId, page, limit, query);

    return c.json(branches, 200);
  });

  app.openapi(getBranchRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { branchId } = c.req.valid('param');

    const branch = await branchesService.getBranch(activeOrganizationId, branchId);

    return c.json(branch, 200);
  });

  app.openapi(updateBranchRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { branchId } = c.req.valid('param');
    const input = c.req.valid('json');

    const branch = await branchesService.updateBranch(activeOrganizationId, branchId, input);

    return c.json(branch, 200);
  });

  app.openapi(deleteBranchRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { branchId } = c.req.valid('param');

    await branchesService.deleteBranch(activeOrganizationId, branchId);

    return c.body(null, 204);
  });

  return app;
};
