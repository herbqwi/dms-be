import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { BadRequestException, UnauthorizedException } from '../../../lib/exceptions';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import { deleteMemberRoute, getOrganizationsRoute, getOrganizationStaffRoute } from './organizations.openapi';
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

  app.openapi(getOrganizationStaffRoute, async (c) => {
    const organizationId = c.get('activeOrganizationId');
    if (!organizationId) {
      throw new BadRequestException('No active organization');
    }

    const staff = await organizationsService.getOrganizationStaff(organizationId);

    return c.json(staff, 200);
  });

  app.openapi(deleteMemberRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }
    const { organizationId, memberId } = c.req.valid('param');
    const result = await organizationsService.deleteMember(organizationId, memberId, userId);
    return c.json(result, 200);
  });

  return app;
};
