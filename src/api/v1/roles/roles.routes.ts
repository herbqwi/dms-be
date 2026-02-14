import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  triggerPermissionChangedNotification,
  triggerPermissionChangedNotificationByUserId,
} from '../../../lib/notification-triggers';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import {
  getOrganizationId,
  requireParam,
  withOrganizationAndPermission,
} from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  createRoleRoute,
  deleteRoleRoute,
  getGroupedPermissionsRoute,
  getMemberPermissionsRoute,
  getMyPermissionsRoute,
  getPermissionsRoute,
  getRoleRoute,
  getRolesRoute,
  resetMemberPermissionsRoute,
  setMemberPermissionsRoute,
  setRolePermissionsRoute,
  updateRoleRoute,
} from './roles.openapi';
import { RolesService } from './roles.service';

export const rolesRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const rolesService = new RolesService(db);

  app.use('*', requireAuth);

  app.openapi(getMyPermissionsRoute, async (c) => {
    getOrganizationId(c);
    const permissions = c.get('permissions');
    const userRole = c.get('userRole');
    const isOwner = c.get('isOwner');
    const dentistId = c.get('dentistId') ?? null;
    return c.json(
      {
        permissions: Array.from(permissions),
        role: userRole,
        isOwner,
        dentistId,
      },
      200
    );
  });

  app.openapi(getPermissionsRoute, async (c) => {
    const { page, limit } = c.req.valid('query');
    const permissions = await rolesService.getAllPermissions(page, limit);
    return c.json(permissions, 200);
  });

  app.openapi(getGroupedPermissionsRoute, async (c) => {
    const grouped = await rolesService.getGroupedPermissions();
    return c.json(grouped, 200);
  });

  app.openapi(getMemberPermissionsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_READ);
    const params = c.req.valid('param');
    const memberId = requireParam(params, 'memberId');
    const memberPermissions = await rolesService.getMemberPermissions(organizationId, memberId);
    return c.json(memberPermissions, 200);
  });

  app.openapi(setMemberPermissionsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_UPDATE);
    const params = c.req.valid('param');
    const memberId = requireParam(params, 'memberId');
    const input = c.req.valid('json');
    const memberPermissions = await rolesService.setMemberPermissions(
      organizationId,
      memberId,
      input
    );
    await triggerPermissionChangedNotification(db, memberId, organizationId);
    return c.json(memberPermissions, 200);
  });

  app.openapi(resetMemberPermissionsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_UPDATE);
    const params = c.req.valid('param');
    const memberId = requireParam(params, 'memberId');
    const memberPermissions = await rolesService.resetMemberPermissions(organizationId, memberId);
    await triggerPermissionChangedNotification(db, memberId, organizationId);
    return c.json(memberPermissions, 200);
  });

  app.openapi(createRoleRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_CREATE);
    const input = c.req.valid('json');
    const role = await rolesService.createRole(organizationId, input);
    return c.json(role, 201);
  });

  app.openapi(getRolesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_READ);
    const { page, limit, ...query } = c.req.valid('query');
    const roles = await rolesService.getRoles(organizationId, page, limit, query);
    return c.json(roles, 200);
  });

  app.openapi(getRoleRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_READ);
    const params = c.req.valid('param');
    const roleId = requireParam(params, 'roleId');
    const role = await rolesService.getRoleWithPermissions(organizationId, roleId);
    return c.json(role, 200);
  });

  app.openapi(updateRoleRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_UPDATE);
    const params = c.req.valid('param');
    const roleId = requireParam(params, 'roleId');
    const input = c.req.valid('json');
    await rolesService.updateRole(organizationId, roleId, input);
    const role = await rolesService.getRoleWithPermissions(organizationId, roleId);
    return c.json(role, 200);
  });

  app.openapi(deleteRoleRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_DELETE);
    const params = c.req.valid('param');
    const roleId = requireParam(params, 'roleId');
    await rolesService.deleteRole(organizationId, roleId);
    return c.body(null, 204);
  });

  app.openapi(setRolePermissionsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ROLES_UPDATE);
    const params = c.req.valid('param');
    const roleId = requireParam(params, 'roleId');
    const input = c.req.valid('json');
    const roleBeforeUpdate = await rolesService.getRole(organizationId, roleId);
    const role = await rolesService.setRolePermissions(organizationId, roleId, input);
    const affectedMembers = await rolesService.getMembersAffectedByRoleChange(
      organizationId,
      roleBeforeUpdate.name
    );
    await Promise.all(
      affectedMembers.map((member) =>
        triggerPermissionChangedNotificationByUserId(db, member.userId, organizationId)
      )
    );
    return c.json(role, 200);
  });

  return app;
};
