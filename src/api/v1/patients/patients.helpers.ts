import { ERROR_MESSAGES } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '../../../lib/exceptions';

export const ensureOrganizationAccess = (activeOrganizationId: string | null): string => {
  if (!activeOrganizationId) {
    throw new BadRequestException(ERROR_MESSAGES.NO_ACTIVE_ORGANIZATION);
  }
  return activeOrganizationId;
};

export const checkPatientAccess = async (
  db: Database,
  patientId: string,
  activeOrganizationId: string | null
): Promise<void> => {
  const organizationId = ensureOrganizationAccess(activeOrganizationId);

  const existingPatient = await db.query.patient.findFirst({
    where: (patients, { eq }) => eq(patients.id, patientId),
    columns: { id: true, organizationId: true },
  });

  if (!existingPatient) {
    throw new NotFoundException('Patient not found');
  }

  if (existingPatient.organizationId !== organizationId) {
    throw new ForbiddenException('You do not have access to this patient');
  }
};

export const handlePatientDuplicateError = (error: unknown): never => {
  if (error instanceof Error && error.message.includes('patient_organization_custom_id_unique')) {
    throw new ConflictException(
      'A patient with this custom ID already exists in this organization'
    );
  }
  throw error;
};

export const calculateAge = (dateOfBirth: Date | null): number | null => {
  if (!dateOfBirth) return null;

  const today = new Date();
  const birthDate = new Date(dateOfBirth);
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  return age;
};
