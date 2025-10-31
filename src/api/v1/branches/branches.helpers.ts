import type { Database } from '../../../db';
import { ConflictException, ForbiddenException, NotFoundException } from '../../../lib/exceptions';
import { checkClinicAccess } from '../clinics/clinics.helpers';

export const checkBranchAccess = async (
  db: Database,
  branchId: string,
  userId: string,
  requireOwner = false
): Promise<void> => {
  const existingBranch = await db.query.branch.findFirst({
    where: (branches, { eq }) => eq(branches.id, branchId),
  });

  if (!existingBranch) {
    throw new NotFoundException('Branch not found');
  }

  await checkClinicAccess(db, existingBranch.clinicId, userId, requireOwner);
};

export const handleBranchDuplicateError = (error: unknown): never => {
  if (error instanceof Error) {
    const errorJson = JSON.stringify(error, Object.getOwnPropertyNames(error));
    const isNameDuplicate =
      errorJson.includes('branch_clinic_name_unique') ||
      error.message.includes('branch_clinic_name_unique');
    const isCodeDuplicate =
      errorJson.includes('branch_clinic_code_unique') ||
      error.message.includes('branch_clinic_code_unique');

    if (isNameDuplicate) {
      throw new ConflictException('A branch with this name already exists in this clinic');
    }

    if (isCodeDuplicate) {
      throw new ConflictException('A branch with this code already exists in this clinic');
    }

    if (errorJson.includes('duplicate key') || errorJson.includes('23505')) {
      throw new ConflictException('This branch already exists');
    }
  }
  throw error;
};

export const ensureClinicAccess = async (
  db: Database,
  clinicId: string,
  userId: string
): Promise<void> => {
  try {
    await checkClinicAccess(db, clinicId, userId);
  } catch (error) {
    if (error instanceof NotFoundException) {
      throw new ForbiddenException('You do not have access to this clinic');
    }
    throw error;
  }
};
