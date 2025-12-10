import { ERROR_MESSAGES } from '../../../config/constants';
import type { Database } from '../../../db';
import { ConflictException, ForbiddenException, NotFoundException } from '../../../lib/exceptions';

export const checkBranchAccess = async (
  db: Database,
  branchId: string,
  activeOrganizationId: string | null
): Promise<void> => {
  if (!activeOrganizationId) {
    throw new ForbiddenException(ERROR_MESSAGES.NO_ACTIVE_ORGANIZATION);
  }

  const existingBranch = await db.query.branch.findFirst({
    where: (branches, { eq }) => eq(branches.id, branchId),
  });

  if (!existingBranch) {
    throw new NotFoundException(ERROR_MESSAGES.BRANCH_NOT_FOUND);
  }

  if (existingBranch.organizationId !== activeOrganizationId) {
    throw new ForbiddenException(ERROR_MESSAGES.BRANCH_ACCESS_DENIED);
  }
};

export const handleBranchDuplicateError = (error: unknown): never => {
  if (error instanceof Error) {
    const errorJson = JSON.stringify(error, Object.getOwnPropertyNames(error));
    const isNameDuplicate =
      errorJson.includes('branch_organization_name_unique') ||
      error.message.includes('branch_organization_name_unique');
    const isCodeDuplicate =
      errorJson.includes('branch_organization_code_unique') ||
      error.message.includes('branch_organization_code_unique');

    if (isNameDuplicate) {
      throw new ConflictException(ERROR_MESSAGES.BRANCH_NAME_DUPLICATE);
    }

    if (isCodeDuplicate) {
      throw new ConflictException(ERROR_MESSAGES.BRANCH_CODE_DUPLICATE);
    }

    if (errorJson.includes('duplicate key') || errorJson.includes('23505')) {
      throw new ConflictException(ERROR_MESSAGES.DUPLICATE_RESOURCE);
    }
  }
  throw error;
};

export const ensureOrganizationAccess = (activeOrganizationId: string | null): string => {
  if (!activeOrganizationId) {
    throw new ForbiddenException(ERROR_MESSAGES.NO_ACTIVE_ORGANIZATION);
  }
  return activeOrganizationId;
};
