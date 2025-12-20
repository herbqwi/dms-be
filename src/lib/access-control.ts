import { ERROR_MESSAGES } from '../config/constants';
import type { Database } from '../db';
import { BadRequestException, ForbiddenException, NotFoundException } from './exceptions';

export const ensureOrganizationAccess = (activeOrganizationId: string | null): string => {
  if (!activeOrganizationId) {
    throw new BadRequestException(ERROR_MESSAGES.NO_ACTIVE_ORGANIZATION);
  }
  return activeOrganizationId;
};

export interface OrganizationScopedEntity {
  id: string;
  organizationId: string;
}

export type EntityQueryFn<T> = (db: Database, entityId: string) => Promise<T | undefined>;

export type AccessChecker<T> = (
  db: Database,
  entityId: string,
  activeOrganizationId: string | null
) => Promise<T>;

export const createAccessChecker = <T extends OrganizationScopedEntity>(
  entityName: string,
  queryFn: EntityQueryFn<T>
): AccessChecker<T> => {
  return async (
    db: Database,
    entityId: string,
    activeOrganizationId: string | null
  ): Promise<T> => {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const entity = await queryFn(db, entityId);

    if (!entity) {
      throw new NotFoundException(`${entityName} not found`);
    }

    if (entity.organizationId !== organizationId) {
      throw new ForbiddenException(`You do not have access to this ${entityName.toLowerCase()}`);
    }

    return entity;
  };
};

export const checkEntityAccess = <T extends OrganizationScopedEntity>(
  entityName: string,
  entity: T | undefined,
  activeOrganizationId: string | null
): T => {
  const organizationId = ensureOrganizationAccess(activeOrganizationId);

  if (!entity) {
    throw new NotFoundException(`${entityName} not found`);
  }

  if (entity.organizationId !== organizationId) {
    throw new ForbiddenException(`You do not have access to this ${entityName.toLowerCase()}`);
  }

  return entity;
};
