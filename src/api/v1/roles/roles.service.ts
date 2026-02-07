import { and, count, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import { member, memberPermission, permission, role, rolePermission } from '../../../db/schema';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '../../../lib/exceptions';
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
  GroupedPermissionsResponse,
  MemberPermissionsResponse,
  PermissionResponse,
  RoleQueryFilters,
  RoleResponse,
  RoleWithPermissions,
  SetMemberPermissionsInput,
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

  async getGroupedPermissions(): Promise<GroupedPermissionsResponse> {
    const groups = await this.db
      .select({
        resource: permission.resource,
        permissions: sql<PermissionResponse[]>`json_agg(json_build_object(
            'id', ${permission.id},
            'name', ${permission.name},
            'description', ${permission.description},
            'resource', ${permission.resource},
            'action', ${permission.action},
            'createdAt', ${permission.createdAt}
          ) ORDER BY ${permission.action} ASC)`.as('permissions'),
      })
      .from(permission)
      .groupBy(permission.resource)
      .orderBy(permission.resource);

    return { groups };
  }

  async getMemberPermissions(
    activeOrganizationId: string | null,
    memberId: string
  ): Promise<MemberPermissionsResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const [result] = await this.db.execute<{
      member_id: string;
      member_role: string;
      role_permissions: string[] | null;
      member_permissions: string[] | null;
    }>(sql`
      SELECT
        m.id AS member_id,
        m.role AS member_role,
        (
          SELECT COALESCE(array_agg(p.name), ARRAY[]::text[])
          FROM ${role} r
          JOIN ${rolePermission} rp ON rp.role_id = r.id
          JOIN ${permission} p ON p.id = rp.permission_id
          WHERE r.name = m.role
            AND (r.organization_id = ${organizationId} OR r.organization_id IS NULL)
        ) AS role_permissions,
        (
          SELECT COALESCE(array_agg(p.name), ARRAY[]::text[])
          FROM ${memberPermission} mp
          JOIN ${permission} p ON p.id = mp.permission_id
          WHERE mp.member_id = m.id
        ) AS member_permissions
      FROM ${member} m
      WHERE m.id = ${memberId}
        AND m.organization_id = ${organizationId}
      LIMIT 1
    `);

    if (!result) {
      throw new NotFoundException('Member not found');
    }

    const rolePerms = result.role_permissions ?? [];
    const memberPerms = result.member_permissions ?? [];
    const hasCustomPermissions = memberPerms.length > 0;

    return {
      memberId,
      role: result.member_role,
      hasCustomPermissions,
      permissions: hasCustomPermissions ? memberPerms : rolePerms,
      rolePermissions: rolePerms,
    };
  }

  async setMemberPermissions(
    activeOrganizationId: string | null,
    memberId: string,
    input: SetMemberPermissionsInput
  ): Promise<MemberPermissionsResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const memberRecord = await this.db.query.member.findFirst({
      where: and(eq(member.id, memberId), eq(member.organizationId, organizationId)),
    });

    if (!memberRecord) {
      throw new NotFoundException('Member not found');
    }

    if (memberRecord.role === 'owner') {
      throw new ForbiddenException('Cannot modify owner permissions');
    }

    await this.db.transaction(async (tx) => {
      await tx.delete(memberPermission).where(eq(memberPermission.memberId, memberId));

      if (input.permissionIds.length > 0) {
        const validPermissions = await tx
          .select({ id: permission.id })
          .from(permission)
          .where(inArray(permission.id, input.permissionIds));

        const validPermissionIds = validPermissions.map((p) => p.id);

        if (validPermissionIds.length > 0) {
          await tx.insert(memberPermission).values(
            validPermissionIds.map((permId) => ({
              memberId,
              permissionId: permId,
            }))
          );
        }
      }
    });

    return this.getMemberPermissions(activeOrganizationId, memberId);
  }

  async resetMemberPermissions(
    activeOrganizationId: string | null,
    memberId: string
  ): Promise<MemberPermissionsResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const memberRecord = await this.db.query.member.findFirst({
      where: and(eq(member.id, memberId), eq(member.organizationId, organizationId)),
    });

    if (!memberRecord) {
      throw new NotFoundException('Member not found');
    }

    await this.db.delete(memberPermission).where(eq(memberPermission.memberId, memberId));

    return this.getMemberPermissions(activeOrganizationId, memberId);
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

  async getMembersAffectedByRoleChange(
    organizationId: string,
    roleName: string
  ): Promise<Array<{ memberId: string; userId: string }>> {
    const affectedMembers = await this.db
      .select({ memberId: member.id, userId: member.userId })
      .from(member)
      .where(
        and(
          eq(member.organizationId, organizationId),
          eq(member.role, roleName),
          sql`${member.id} NOT IN (SELECT DISTINCT ${memberPermission.memberId} FROM ${memberPermission})`
        )
      );

    return affectedMembers;
  }
}
