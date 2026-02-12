import type { Context, Next } from 'hono';

import { db } from '../db';
import { ForbiddenException, UnauthorizedException } from '../lib/exceptions';
import { createPermissionCache, getUserPermissionsCached } from '../lib/rbac';
import { createSubscriptionCache } from '../lib/subscription-limits';
import { conversionGuard } from './conversion-guard';

export const requireSuperAdmin = async (c: Context, next: Next) => {
  const user = c.get('user');
  const session = c.get('session');

  if (!user || !session) {
    throw new UnauthorizedException();
  }

  if (!user.isSuperAdmin) {
    throw new ForbiddenException('Super admin access required');
  }

  await next();
};

export const requireAuth = async (c: Context, next: Next) => {
  const user = c.get('user');
  const session = c.get('session');
  const activeOrganizationId = c.get('activeOrganizationId');

  if (!user || !session) {
    throw new UnauthorizedException();
  }

  if (!c.get('subscriptionCache')) {
    c.set('subscriptionCache', createSubscriptionCache());
  }

  if (!c.get('permissionCache')) {
    c.set('permissionCache', createPermissionCache());
  }

  if (activeOrganizationId) {
    const { permissions, roleName, isOwner, dentistId } = await getUserPermissionsCached(
      db,
      user.id,
      activeOrganizationId,
      c.get('permissionCache')
    );

    if (!roleName && permissions.size === 0) {
      throw new ForbiddenException('Not a member of this organization');
    }

    c.set('permissions', permissions);
    c.set('userRole', roleName);
    c.set('isOwner', isOwner);
    c.set('dentistId', dentistId);
  } else {
    c.set('permissions', new Set());
    c.set('userRole', '');
    c.set('isOwner', false);
    c.set('dentistId', null);
  }

  await conversionGuard(c, next);
};
