import { and, count, eq, ilike, inArray, isNull, or } from 'drizzle-orm';

import type { Database } from '../../../db';
import { permission, role, rolePermission } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import {
  checkRoleAccess,
  ensureNotSystemRole,
  ensureOrganizationAccess,
  handleRoleDuplicateError,
} from './roles.helpers';
import type {
  AssignPermissionsInput,
  CreateRoleInput,
  PermissionResponse,
  RoleQueryFilters,
  RoleResponse,
  RoleWithPermissions,
  UpdateRoleInput,
} from './roles.schema';

export class RolesService {
  constructor(private db: Database) {}

  async createRole(
    activeOrganizationId: string | null,
    input: CreateRoleInput
  ): Promise<RoleWithPermissions> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    try {
      const newRole = await this.db.transaction(async (tx) => {
        const [insertedRole] = await tx
          .insert(role)
          .values({
            name: input.name,
            description: input.description || null,
            organizationId,
            isSystem: false,
          })
          .returning();

        if (!insertedRole) {
          throw new BadRequestException('Failed to create role');
        }

        if (input.permissionIds && input.permissionIds.length > 0) {
          await this.assignPermissionsToRoleWithTx(tx, insertedRole.id, input.permissionIds);
        }

        return insertedRole;
      });

      return this.getRoleWithPermissions(activeOrganizationId, newRole.id);
    } catch (error) {
      return handleRoleDuplicateError(error);
    }
  }

  async getRoles(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: RoleQueryFilters
  ): Promise<PaginatedResponse<RoleResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);
    const includeSystem = query.includeSystem !== 'false';

    const conditions = includeSystem
      ? [or(eq(role.organizationId, organizationId), isNull(role.organizationId))]
      : [eq(role.organizationId, organizationId)];

    if (query.search) {
      conditions.push(
        or(ilike(role.name, `%${query.search}%`), ilike(role.description, `%${query.search}%`))!
      );
    }

    const whereClause = and(...conditions);

    const [roles, totalResult] = await Promise.all([
      this.db.query.role.findMany({
        where: whereClause,
        limit,
        offset,
        orderBy: (r, { desc }) => [desc(r.createdAt)],
      }),
      this.db.select({ count: count() }).from(role).where(whereClause),
    ]);

    const total = totalResult[0]?.count ?? 0;
    return createPaginatedResponse(roles, total, page, limit);
  }

  async getRole(activeOrganizationId: string | null, roleId: string): Promise<RoleResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const roleRecord = await this.db.query.role.findFirst({
      where: and(
        eq(role.id, roleId),
        or(eq(role.organizationId, organizationId), isNull(role.organizationId))
      ),
    });

    if (!roleRecord) {
      throw new NotFoundException('Role not found');
    }

    return roleRecord;
  }

  async getRoleWithPermissions(
    activeOrganizationId: string | null,
    roleId: string
  ): Promise<RoleWithPermissions> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const roleRecord = await this.db.query.role.findFirst({
      where: and(
        eq(role.id, roleId),
        or(eq(role.organizationId, organizationId), isNull(role.organizationId))
      ),
      with: {
        rolePermissions: {
          with: { permission: true },
        },
      },
    });

    if (!roleRecord) {
      throw new NotFoundException('Role not found');
    }

    return {
      ...roleRecord,
      permissions: roleRecord.rolePermissions.map((rp) => rp.permission),
    };
  }

  async updateRole(
    activeOrganizationId: string | null,
    roleId: string,
    input: UpdateRoleInput
  ): Promise<RoleResponse> {
    const existingRole = await checkRoleAccess(this.db, roleId, activeOrganizationId);
    ensureNotSystemRole(existingRole, 'update');

    const updateData = pickDefinedFields(input, ['description']);

    if (Object.keys(updateData).length === 0) {
      return this.getRole(activeOrganizationId, roleId);
    }

    try {
      const [updatedRole] = await this.db
        .update(role)
        .set(updateData)
        .where(eq(role.id, roleId))
        .returning();

      if (!updatedRole) {
        throw new BadRequestException('Failed to update role');
      }

      return updatedRole;
    } catch (error) {
      return handleRoleDuplicateError(error);
    }
  }

  async deleteRole(activeOrganizationId: string | null, roleId: string): Promise<void> {
    const existingRole = await checkRoleAccess(this.db, roleId, activeOrganizationId);
    ensureNotSystemRole(existingRole, 'delete');

    await this.db.delete(role).where(eq(role.id, roleId));
  }

  async getRolePermissions(
    activeOrganizationId: string | null,
    roleId: string
  ): Promise<PermissionResponse[]> {
    const roleWithPerms = await this.getRoleWithPermissions(activeOrganizationId, roleId);
    return roleWithPerms.permissions;
  }

  async setRolePermissions(
    activeOrganizationId: string | null,
    roleId: string,
    input: AssignPermissionsInput
  ): Promise<RoleWithPermissions> {
    const existingRole = await checkRoleAccess(this.db, roleId, activeOrganizationId);
    ensureNotSystemRole(existingRole, 'update');

    await this.db.transaction(async (tx) => {
      await tx.delete(rolePermission).where(eq(rolePermission.roleId, roleId));

      if (input.permissionIds.length > 0) {
        await this.assignPermissionsToRoleWithTx(tx, roleId, input.permissionIds);
      }
    });

    return this.getRoleWithPermissions(activeOrganizationId, roleId);
  }

  async getAllPermissions(
    page: number,
    limit: number
  ): Promise<PaginatedResponse<PermissionResponse>> {
    const offset = calculateOffset(page, limit);

    const [permissions, totalResult] = await Promise.all([
      this.db.query.permission.findMany({
        limit,
        offset,
        orderBy: (p, { desc }) => [desc(p.createdAt)],
      }),
      this.db.select({ count: count() }).from(permission),
    ]);

    const total = totalResult[0]?.count ?? 0;
    return createPaginatedResponse(permissions, total, page, limit);
  }

  private async assignPermissionsToRoleWithTx(
    tx: Database | Parameters<Parameters<Database['transaction']>[0]>[0],
    roleId: string,
    permissionIds: string[]
  ): Promise<void> {
    const existingPermissions = await tx
      .select({ id: permission.id })
      .from(permission)
      .where(inArray(permission.id, permissionIds));

    const validPermissionIds = existingPermissions.map((p) => p.id);

    if (validPermissionIds.length > 0) {
      await tx.insert(rolePermission).values(
        validPermissionIds.map((permId) => ({
          roleId,
          permissionId: permId,
        }))
      );
    }
  }
}
