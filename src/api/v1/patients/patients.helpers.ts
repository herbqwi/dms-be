import { ERROR_CODES } from '../../../config/constants';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { ConflictException } from '../../../lib/exceptions';

export { ensureOrganizationAccess };

export const checkPatientAccess = createAccessChecker('Patient', async (db, patientId) =>
  db.query.patient.findFirst({
    where: (p, { eq }) => eq(p.id, patientId),
    columns: { id: true, organizationId: true },
  })
);

interface PostgresError {
  code?: string;
  constraint_name?: string;
  constraint?: string;
  detail?: string;
  column_name?: string;
}

function getConstraintField(error: unknown): { field: string; code: string } | null {
  const errorStr = String(error);
  const errorObj = error as { cause?: PostgresError };
  const constraint = errorObj?.cause?.constraint_name || errorObj?.cause?.constraint || '';
  if (constraint.includes('phone') || errorStr.includes('phone')) {
    return { field: 'phone', code: ERROR_CODES.DUPLICATE_PHONE };
  }
  if (constraint.includes('email') || errorStr.includes('email')) {
    return { field: 'email', code: ERROR_CODES.DUPLICATE_EMAIL };
  }
  if (constraint.includes('custom_id') || errorStr.includes('custom_id')) {
    return { field: 'customId', code: ERROR_CODES.DUPLICATE_ENTRY };
  }
  return null;
}

export const handlePatientDuplicateError = (error: unknown): never => {
  const errorObj = error as { cause?: PostgresError };
  const errorStr = String(error);
  const isUniqueViolation =
    errorObj?.cause?.code === '23505' ||
    errorStr.includes('23505') ||
    errorStr.includes('unique constraint');
  if (isUniqueViolation) {
    const fieldInfo = getConstraintField(error);
    if (fieldInfo) {
      throw new ConflictException(
        `A patient with this ${fieldInfo.field} already exists`,
        fieldInfo.code,
        { field: fieldInfo.field }
      );
    }
    throw new ConflictException(
      'A patient with this information already exists in this organization',
      ERROR_CODES.DUPLICATE_ENTRY
    );
  }
  throw error;
};

export const calculateAge = (dateOfBirth: Date | string | null): number | null => {
  if (!dateOfBirth) return null;

  const today = new Date();
  const birthDate = dateOfBirth instanceof Date ? dateOfBirth : new Date(dateOfBirth);
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  return age;
};
