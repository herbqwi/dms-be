import { ERROR_MESSAGES } from '../../../config/constants';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { ConflictException } from '../../../lib/exceptions';

export { ensureOrganizationAccess };

export const checkBranchAccess = createAccessChecker('Branch', async (db, branchId) =>
  db.query.branch.findFirst({
    where: (b, { eq }) => eq(b.id, branchId),
    columns: { id: true, organizationId: true },
  })
);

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
