import { and, eq, isNull, or } from 'drizzle-orm';

import { RBAC, SYSTEM_ROLES } from '../../config/constants';
import type { Database } from '../../db';
import { dentist, member, role } from '../../db/schema';
import type {
  PermissionCache,
  PermissionCheckResult,
  PermissionSet,
  UserPermissionContext,
} from './types';

export const createPermissionCache = (): PermissionCache => new Map();

const buildCacheKey = (userId: string, organizationId: string): string =>
  `${userId}${RBAC.CACHE_KEY_SEPARATOR}${organizationId}`;

export const getUserPermissions = async (
  db: Database,
  userId: string,
  organizationId: string
): Promise<UserPermissionContext> => {
  const [memberRecord, dentistRecord] = await Promise.all([
    db.query.member.findFirst({
      where: and(eq(member.userId, userId), eq(member.organizationId, organizationId)),
      columns: { id: true, role: true },
      with: {
        memberPermissions: {
          with: { permission: true },
        },
      },
    }),
    db.query.dentist.findFirst({
      where: and(eq(dentist.userId, userId), eq(dentist.organizationId, organizationId)),
      columns: { id: true },
    }),
  ]);

  const dentistId = dentistRecord?.id ?? null;

  if (!memberRecord) {
    return {
      userId,
      organizationId,
      roleName: '',
      permissions: new Set(),
      isOwner: false,
      dentistId,
    };
  }

  const roleName = memberRecord.role;
  const isOwner = roleName === SYSTEM_ROLES.OWNER;

  if (isOwner) {
    return {
      userId,
      organizationId,
      roleName,
      permissions: new Set([RBAC.OWNER_WILDCARD]),
      isOwner: true,
      dentistId,
    };
  }

  const hasCustomPermissions = memberRecord.memberPermissions.length > 0;

  if (hasCustomPermissions) {
    const permissions: PermissionSet = new Set(
      memberRecord.memberPermissions.map((mp) => mp.permission.name)
    );
    return { userId, organizationId, roleName, permissions, isOwner: false, dentistId };
  }

  const roleRecord = await db.query.role.findFirst({
    where: and(
      eq(role.name, roleName),
      or(isNull(role.organizationId), eq(role.organizationId, organizationId))
    ),
    with: {
      rolePermissions: {
        with: { permission: true },
      },
    },
    orderBy: (r, { desc }) => [desc(r.organizationId)],
  });

  if (!roleRecord) {
    return {
      userId,
      organizationId,
      roleName,
      permissions: new Set(),
      isOwner: false,
      dentistId,
    };
  }

  const permissions: PermissionSet = new Set(
    roleRecord.rolePermissions.map((rp) => rp.permission.name)
  );

  return { userId, organizationId, roleName, permissions, isOwner, dentistId };
};

export const getUserPermissionsCached = async (
  db: Database,
  userId: string,
  organizationId: string,
  cache: PermissionCache
): Promise<UserPermissionContext> => {
  const cacheKey = buildCacheKey(userId, organizationId);
  const cached = cache.get(cacheKey);

  if (cached) {
    const isOwner = cached.has(RBAC.OWNER_WILDCARD);
    const dentistRecord = await db.query.dentist.findFirst({
      where: and(eq(dentist.userId, userId), eq(dentist.organizationId, organizationId)),
      columns: { id: true },
    });
    return { userId, organizationId, roleName: '', permissions: cached, isOwner, dentistId: dentistRecord?.id ?? null };
  }

  const result = await getUserPermissions(db, userId, organizationId);
  cache.set(cacheKey, result.permissions);

  return result;
};

export const hasPermission = (permissions: PermissionSet, required: string): boolean => {
  if (permissions.has(RBAC.OWNER_WILDCARD)) return true;
  return permissions.has(required);
};

export const hasAnyPermission = (permissions: PermissionSet, required: string[]): boolean => {
  if (permissions.has(RBAC.OWNER_WILDCARD)) return true;
  return required.some((p) => permissions.has(p));
};

export const hasAllPermissions = (permissions: PermissionSet, required: string[]): boolean => {
  if (permissions.has(RBAC.OWNER_WILDCARD)) return true;
  return required.every((p) => permissions.has(p));
};

export const checkPermissions = (
  permissions: PermissionSet,
  required: string[]
): PermissionCheckResult => {
  if (permissions.has(RBAC.OWNER_WILDCARD)) {
    return { allowed: true, missing: [] };
  }

  const missing = required.filter((p) => !permissions.has(p));
  return { allowed: missing.length === 0, missing };
};
