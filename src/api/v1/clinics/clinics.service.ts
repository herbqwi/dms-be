import { eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { clinic } from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import { paginateArray, type PaginatedResponse } from '../../../lib';
import { BadRequestException } from '../../../lib/exceptions';
import { checkClinicAccess, handleDuplicateError } from './clinics.helpers';
import type { ClinicResponse, CreateClinicInput, UpdateClinicInput } from './clinics.schema';

export class ClinicsService {
  constructor(private db: Database) {}

  async createClinic(userId: string, input: CreateClinicInput): Promise<ClinicResponse> {
    try {
      const [newClinic] = await this.db
        .insert(clinic)
        .values({
          name: input.name,
          description: input.description || null,
          phone: input.phone || null,
          address: input.address || null,
          logo: input.logo || null,
          ownerId: userId,
        })
        .returning();

      if (!newClinic) {
        throw new BadRequestException('Failed to create clinic');
      }

      return serializeModel(newClinic);
    } catch (error) {
      return handleDuplicateError(error);
    }
  }

  async getClinics(
    userId: string,
    page = 1,
    limit = 50
  ): Promise<PaginatedResponse<ClinicResponse>> {
    const ownedClinics = await this.db.query.clinic.findMany({
      where: (clinics, { eq }) => eq(clinics.ownerId, userId),
    });

    const memberClinics = await this.db.query.clinicMember.findMany({
      where: (members, { eq }) => eq(members.userId, userId),
      with: {
        clinic: true,
      },
    });

    const allClinics = [
      ...ownedClinics.map((c) => serializeModel(c)),
      ...memberClinics.map((m) => serializeModel(m.clinic)),
    ];

    return paginateArray(allClinics, page, limit);
  }

  async getClinic(userId: string, clinicId: string) {
    await checkClinicAccess(this.db, clinicId, userId);

    const existingClinic = await this.db.query.clinic.findFirst({
      where: (clinics, { eq }) => eq(clinics.id, clinicId),
    });

    return serializeModel(existingClinic!);
  }

  async updateClinic(userId: string, clinicId: string, input: UpdateClinicInput) {
    await checkClinicAccess(this.db, clinicId, userId, true);

    const existingClinic = await this.db.query.clinic.findFirst({
      where: (clinics, { eq }) => eq(clinics.id, clinicId),
    });

    try {
      const [updatedClinic] = await this.db
        .update(clinic)
        .set({
          name: input.name ?? existingClinic!.name,
          description: input.description ?? existingClinic!.description,
          phone: input.phone ?? existingClinic!.phone,
          address: input.address ?? existingClinic!.address,
          logo: input.logo ?? existingClinic!.logo,
          updatedAt: new Date(),
        })
        .where(eq(clinic.id, clinicId))
        .returning();

      if (!updatedClinic) {
        throw new BadRequestException('Failed to update clinic');
      }

      return serializeModel(updatedClinic);
    } catch (error) {
      return handleDuplicateError(error);
    }
  }

  async deleteClinic(userId: string, clinicId: string) {
    await checkClinicAccess(this.db, clinicId, userId, true);

    await this.db.delete(clinic).where(eq(clinic.id, clinicId));
  }
}
