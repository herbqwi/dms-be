import { treatment } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { ConflictException } from '../../../lib/exceptions';
import type { FilterRegistry } from '../../../lib/filters';

export { ensureOrganizationAccess };

export const TREATMENT_FILTER_REGISTRY: FilterRegistry = {
  name: { type: 'text', column: treatment.name, searchable: true, sortable: true },
  code: { type: 'text', column: treatment.code, searchable: true, sortable: true },
  description: { type: 'text', column: treatment.description, searchable: true },
  isActive: { type: 'boolean', column: treatment.isActive, sortable: true },
  price: { type: 'number', column: treatment.price, sortable: true },
  sortOrder: { type: 'number', column: treatment.sortOrder, sortable: true },
  createdAt: { type: 'date', column: treatment.createdAt, sortable: true },
  updatedAt: { type: 'date', column: treatment.updatedAt, sortable: true },
};

export const checkTreatmentAccess = createAccessChecker('Treatment', async (db, treatmentId) =>
  db.query.treatment.findFirst({
    where: (t, { eq }) => eq(t.id, treatmentId),
    columns: { id: true, organizationId: true },
  })
);

export const handleTreatmentDuplicateError = (error: unknown): never => {
  if (error instanceof Error) {
    const errorJson = JSON.stringify(error, Object.getOwnPropertyNames(error));
    const isNameDuplicate =
      errorJson.includes('treatment_organization_name_unique') ||
      error.message.includes('treatment_organization_name_unique');
    const isCodeDuplicate =
      errorJson.includes('treatment_organization_code_unique') ||
      error.message.includes('treatment_organization_code_unique');

    if (isNameDuplicate) {
      throw ConflictException.duplicateField(
        'name',
        'A treatment with this name already exists in this organization'
      );
    }

    if (isCodeDuplicate) {
      throw ConflictException.duplicateField(
        'code',
        'A treatment with this code already exists in this organization'
      );
    }

    if (errorJson.includes('duplicate key') || errorJson.includes('23505')) {
      throw new ConflictException('Treatment already exists');
    }
  }

  throw error;
};
