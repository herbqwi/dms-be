import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { PERMISSIONS } from '../../../config/constants';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '../../../lib/exceptions';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  deleteOrganizationMemberRoute,
  getOrganizationsRoute,
  getOrganizationStaffRoute,
} from './organizations.openapi';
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

  app.openapi(deleteOrganizationMemberRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_UPDATE);
    const params = c.req.valid('param');
    const paramOrganizationId = requireParam(params, 'organizationId');
    if (paramOrganizationId !== organizationId) {
      throw new ForbiddenException('You do not have access to this organization');
    }
    const memberId = requireParam(params, 'memberId');
    await organizationsService.removeStaffMember(organizationId, memberId);
    return c.body(null, 204);
  });

  return app;
};
