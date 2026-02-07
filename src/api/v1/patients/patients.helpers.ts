import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { ConflictException } from '../../../lib/exceptions';

export { ensureOrganizationAccess };

export const checkPatientAccess = createAccessChecker('Patient', async (db, patientId) =>
  db.query.patient.findFirst({
    where: (p, { and, eq }) => and(eq(p.id, patientId), eq(p.isActive, true)),
    columns: { id: true, organizationId: true },
  })
);

export const handlePatientDuplicateError = (error: unknown): never => {
  const errorObj = error as { cause?: { code?: string; constraint_name?: string } };
  const isUniqueViolation =
    errorObj?.cause?.code === '23505' ||
    errorObj?.cause?.constraint_name === 'patient_organization_custom_id_unique' ||
    String(error).includes('patient_organization_custom_id_unique') ||
    String(error).includes('23505');

  if (isUniqueViolation) {
    throw new ConflictException(
      'A patient with this custom ID already exists in this organization'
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
