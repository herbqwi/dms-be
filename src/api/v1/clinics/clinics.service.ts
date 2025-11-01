import { count, eq, or } from 'drizzle-orm';

import type { Database } from '../../../db';
import { clinic, clinicMember } from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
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
    const offset = calculateOffset(page, limit);

    const clinicsQuery = this.db
      .select({
        id: clinic.id,
        name: clinic.name,
        description: clinic.description,
        phone: clinic.phone,
        address: clinic.address,
        logo: clinic.logo,
        ownerId: clinic.ownerId,
        createdAt: clinic.createdAt,
        updatedAt: clinic.updatedAt,
      })
      .from(clinic)
      .where(or(eq(clinic.ownerId, userId), eq(clinicMember.userId, userId)))
      .leftJoin(clinicMember, eq(clinic.id, clinicMember.clinicId))
      .groupBy(clinic.id)
      .limit(limit)
      .offset(offset);

    const countQuery = this.db
      .select({ count: count() })
      .from(clinic)
      .where(or(eq(clinic.ownerId, userId), eq(clinicMember.userId, userId)))
      .leftJoin(clinicMember, eq(clinic.id, clinicMember.clinicId))
      .groupBy(clinic.id);

    const [clinics, totalResult] = await Promise.all([clinicsQuery, countQuery]);

    const serialized = clinics.map((c) => serializeModel(c));
    const total = totalResult.length;

    return createPaginatedResponse(serialized, total, page, limit);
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
