import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { UnauthorizedException } from '../../../lib/exceptions';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import { getOrganizationsRoute } from './organizations.openapi';
import { OrganizationsService } from './organizations.service';

export const organizationsRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const organizationsService = new OrganizationsService(db);

  app.use('*', requireAuth);

  app.openapi(getOrganizationsRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }

    const organizations = await organizationsService.getUserOrganizationsWithOwner(userId);

    return c.json(organizations, 200);
  });

  return app;
};
