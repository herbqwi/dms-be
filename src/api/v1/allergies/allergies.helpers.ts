import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { ConflictException } from '../../../lib/exceptions';

export { ensureOrganizationAccess };

export const checkAllergyAccess = createAccessChecker(
  'Allergy',
  async (db, allergyId) =>
    db.query.allergy.findFirst({
      where: (a, { eq }) => eq(a.id, allergyId),
      columns: { id: true, organizationId: true },
    })
);

export const handleAllergyDuplicateError = (error: unknown): never => {
  if (error instanceof Error) {
    const errorJson = JSON.stringify(error, Object.getOwnPropertyNames(error));
    const isNameDuplicate =
      errorJson.includes('allergy_org_name_unique') ||
      error.message.includes('allergy_org_name_unique');

    if (isNameDuplicate) {
      throw ConflictException.duplicateField(
        'name',
        'An allergy with this name already exists in this organization'
      );
    }

    if (errorJson.includes('duplicate key') || errorJson.includes('23505')) {
      throw new ConflictException('Allergy already exists');
    }
  }

  throw error;
};
