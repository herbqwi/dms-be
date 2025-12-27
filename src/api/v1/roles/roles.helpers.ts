import { and, eq, isNull, or } from 'drizzle-orm';

import { RBAC_MESSAGES } from '../../../config/constants';
import type { Database } from '../../../db';
import { role } from '../../../db/schema';
import { ensureOrganizationAccess } from '../../../lib/access-control';
import { ConflictException, ForbiddenException, NotFoundException } from '../../../lib/exceptions';

export { ensureOrganizationAccess };

export interface RoleAccessResult {
  id: string;
  organizationId: string | null;
  isSystem: boolean;
}

export const checkRoleAccess = async (
  db: Database,
  roleId: string,
  activeOrganizationId: string | null
): Promise<RoleAccessResult> => {
  const organizationId = ensureOrganizationAccess(activeOrganizationId);

  const roleRecord = await db.query.role.findFirst({
    where: and(
      eq(role.id, roleId),
      or(eq(role.organizationId, organizationId), isNull(role.organizationId))
    ),
    columns: { id: true, organizationId: true, isSystem: true },
  });

  if (!roleRecord) {
    throw new NotFoundException(RBAC_MESSAGES.ROLE_NOT_FOUND);
  }

  if (roleRecord.organizationId !== null && roleRecord.organizationId !== organizationId) {
    throw new ForbiddenException('You do not have access to this role');
  }

  return roleRecord;
};

export const ensureNotSystemRole = (roleRecord: { isSystem: boolean }, action: string): void => {
  if (roleRecord.isSystem) {
    throw new ForbiddenException(
      action === 'delete'
        ? RBAC_MESSAGES.CANNOT_DELETE_SYSTEM_ROLE
        : RBAC_MESSAGES.CANNOT_MODIFY_SYSTEM_ROLE
    );
  }
};

export const handleRoleDuplicateError = (error: unknown): never => {
  const errorObj = error as { cause?: { code?: string; constraint_name?: string } };
  const isUniqueViolation =
    errorObj?.cause?.code === '23505' ||
    errorObj?.cause?.constraint_name === 'role_name_org_unique' ||
    String(error).includes('role_name_org_unique') ||
    String(error).includes('23505');

  if (isUniqueViolation) {
    throw new ConflictException(RBAC_MESSAGES.ROLE_ALREADY_EXISTS);
  }
  throw error;
};
