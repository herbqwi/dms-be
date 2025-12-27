import type { Context } from 'hono';

import type { AppVariables, SubscriptionCache } from '../types/hono';
import { ensureOrganizationAccess } from './access-control';
import { BadRequestException } from './exceptions';
import { checkPermission } from './rbac';

export interface RouteContext {
  organizationId: string;
  subscriptionCache: SubscriptionCache;
  activeOrganizationId: string | null;
}

export const getRouteContext = (c: Context<{ Variables: AppVariables }>): RouteContext => {
  const activeOrganizationId = c.get('activeOrganizationId');
  const organizationId = ensureOrganizationAccess(activeOrganizationId);
  const subscriptionCache = c.get('subscriptionCache');

  return {
    organizationId,
    subscriptionCache,
    activeOrganizationId,
  };
};

export const withOrganizationAndPermission = (
  c: Context<{ Variables: AppVariables }>,
  permission: string
): string => {
  const activeOrganizationId = c.get('activeOrganizationId');
  const organizationId = ensureOrganizationAccess(activeOrganizationId);
  checkPermission(c, permission);
  return organizationId;
};

export const getOrganizationId = (c: Context<{ Variables: AppVariables }>): string => {
  const activeOrganizationId = c.get('activeOrganizationId');
  return ensureOrganizationAccess(activeOrganizationId);
};

export const getSubscriptionCache = (
  c: Context<{ Variables: AppVariables }>
): SubscriptionCache => {
  return c.get('subscriptionCache');
};

export interface PaginationParams {
  page: number;
  limit: number;
}

export const extractPagination = <T extends { page?: number; limit?: number }>(
  query: T
): { pagination: PaginationParams; rest: Omit<T, 'page' | 'limit'> } => {
  const { page = 1, limit = 10, ...rest } = query;
  return {
    pagination: { page, limit },
    rest: rest as Omit<T, 'page' | 'limit'>,
  };
};

export const requireParam = <T extends string>(
  params: Record<string, string | undefined>,
  paramName: T
): string => {
  const value = params[paramName];
  if (!value) {
    throw new BadRequestException(`Missing required parameter: ${paramName}`);
  }
  return value;
};
