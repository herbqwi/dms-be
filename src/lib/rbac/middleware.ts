import type { Context, MiddlewareHandler } from 'hono';

import { RBAC_MESSAGES } from '../../config/constants';
import { ForbiddenException } from '../exceptions';
import { hasAllPermissions, hasAnyPermission, hasPermission } from './permissions';
import type { PermissionSet } from './types';

export const requirePermission = (...requiredPermissions: string[]): MiddlewareHandler => {
  return async (c: Context, next) => {
    const permissions = c.get('permissions') as PermissionSet | undefined;

    if (!permissions) {
      throw new ForbiddenException(RBAC_MESSAGES.PERMISSIONS_NOT_LOADED);
    }

    const hasAccess =
      requiredPermissions.length === 1 && requiredPermissions[0]
        ? hasPermission(permissions, requiredPermissions[0])
        : hasAnyPermission(permissions, requiredPermissions);

    if (!hasAccess) {
      throw new ForbiddenException(
        `${RBAC_MESSAGES.INSUFFICIENT_PERMISSIONS}. Required: ${requiredPermissions.join(' or ')}`
      );
    }

    await next();
  };
};

export const requireAllPermissions = (...requiredPermissions: string[]): MiddlewareHandler => {
  return async (c: Context, next) => {
    const permissions = c.get('permissions') as PermissionSet | undefined;

    if (!permissions) {
      throw new ForbiddenException(RBAC_MESSAGES.PERMISSIONS_NOT_LOADED);
    }

    if (!hasAllPermissions(permissions, requiredPermissions)) {
      const missing = requiredPermissions.filter((p) => !hasPermission(permissions, p));
      throw new ForbiddenException(`Missing permissions: ${missing.join(', ')}`);
    }

    await next();
  };
};

export const checkPermission = (c: Context, permission: string): void => {
  const permissions = c.get('permissions') as PermissionSet | undefined;

  if (!permissions || !hasPermission(permissions, permission)) {
    throw new ForbiddenException(`Missing required permission: ${permission}`);
  }
};

export const checkAnyPermission = (c: Context, requiredPermissions: string[]): void => {
  const permissions = c.get('permissions') as PermissionSet | undefined;

  if (!permissions || !hasAnyPermission(permissions, requiredPermissions)) {
    throw new ForbiddenException(
      `${RBAC_MESSAGES.INSUFFICIENT_PERMISSIONS}. Required one of: ${requiredPermissions.join(', ')}`
    );
  }
};

export const canAccess = (c: Context, permission: string): boolean => {
  const permissions = c.get('permissions') as PermissionSet | undefined;
  return permissions ? hasPermission(permissions, permission) : false;
};
