import type { Database } from '../../../db';
import { BadRequestException, UnauthorizedException } from '../../../lib/exceptions';
import { triggerPermissionChangedNotificationByUserId } from '../../../lib/notification-triggers';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireAuth } from '../../../middlewares/auth';
import {
  deleteMemberRoute,
  getOrganizationsRoute,
  getOrganizationStaffRoute,
} from './organizations.openapi';
import { OrganizationsService } from './organizations.service';

export const organizationsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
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

    const staffQuery = c.req.valid('query');
    const staff = await organizationsService.getOrganizationStaff(organizationId, staffQuery);

    return c.json(staff, 200);
  });

  app.openapi(deleteMemberRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) {
      throw new UnauthorizedException('User not authenticated');
    }
    const { organizationId, memberId } = c.req.valid('param');
    const result = await organizationsService.deleteMember(organizationId, memberId, userId);
    await triggerPermissionChangedNotificationByUserId(db, result.removedUserId, organizationId);
    return c.json(result, 200);
  });

  return app;
};
