import type { Database } from '../../../db';
import { ConflictException, ForbiddenException, NotFoundException } from '../../../lib/exceptions';

export const checkClinicAccess = async (
  db: Database,
  clinicId: string,
  userId: string,
  requireOwner = false
): Promise<{ isOwner: boolean; isMember: boolean }> => {
  const existingClinic = await db.query.clinic.findFirst({
    where: (clinics, { eq }) => eq(clinics.id, clinicId),
  });

  if (!existingClinic) {
    throw new NotFoundException('Clinic not found');
  }

  const isOwner = existingClinic.ownerId === userId;

  if (requireOwner && !isOwner) {
    throw new ForbiddenException('Only the owner can perform this action');
  }

  if (isOwner) {
    return { isOwner: true, isMember: false };
  }

  const isMember = await db.query.clinicMember.findFirst({
    where: (members, { and, eq }) =>
      and(eq(members.clinicId, clinicId), eq(members.userId, userId)),
  });

  if (!isMember) {
    throw new ForbiddenException('You do not have access to this clinic');
  }

  return { isOwner: false, isMember: true };
};

export const handleDuplicateError = (error: unknown): never => {
  if (error instanceof Error) {
    const errorJson = JSON.stringify(error, Object.getOwnPropertyNames(error));
    const isDuplicateError =
      errorJson.includes('clinic_owner_name_unique') ||
      errorJson.includes('duplicate key') ||
      errorJson.includes('23505') ||
      error.message.includes('clinic_owner_name_unique') ||
      error.message.includes('duplicate key');

    if (isDuplicateError) {
      throw new ConflictException('A clinic with this name already exists');
    }
  }
  throw error;
};
