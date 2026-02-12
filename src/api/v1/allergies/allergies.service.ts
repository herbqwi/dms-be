import { and, asc, eq, inArray } from 'drizzle-orm';

import type { Database } from '../../../db';
import { allergy, patientAllergy } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import {
  checkAllergyAccess,
  ensureOrganizationAccess,
  handleAllergyDuplicateError,
} from './allergies.helpers';
import type {
  AllergyResponse,
  CreateAllergyInput,
  GetAllergiesQueryParams,
  PatientAllergyResponse,
  UpdateAllergyInput,
} from './allergies.schema';

export class AllergiesService {
  constructor(private db: Database) {}

  async list(
    activeOrganizationId: string | null,
    params?: GetAllergiesQueryParams
  ): Promise<{ data: AllergyResponse[] }> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const conditions = [eq(allergy.organizationId, organizationId)];

    if (params?.dangerLevel) {
      conditions.push(eq(allergy.dangerLevel, params.dangerLevel));
    }

    const allergies = await this.db
      .select()
      .from(allergy)
      .where(and(...conditions))
      .orderBy(asc(allergy.dangerLevel), asc(allergy.name));

    return { data: allergies };
  }

  async create(
    activeOrganizationId: string | null,
    input: CreateAllergyInput
  ): Promise<AllergyResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    try {
      const [created] = await this.db
        .insert(allergy)
        .values({
          organizationId,
          name: input.name,
          description: input.description ?? null,
          dangerLevel: input.dangerLevel,
        })
        .returning();

      if (!created) {
        throw new BadRequestException('Failed to create allergy');
      }

      return created;
    } catch (error) {
      return handleAllergyDuplicateError(error);
    }
  }

  async update(
    activeOrganizationId: string | null,
    allergyId: string,
    input: UpdateAllergyInput
  ): Promise<AllergyResponse> {
    await checkAllergyAccess(this.db, allergyId, activeOrganizationId);

    const nullableFields: (keyof UpdateAllergyInput)[] = ['description'];

    try {
      const [updated] = await this.db
        .update(allergy)
        .set(pickDefinedFields(input, nullableFields))
        .where(eq(allergy.id, allergyId))
        .returning();

      if (!updated) {
        throw new BadRequestException('Failed to update allergy');
      }

      return updated;
    } catch (error) {
      return handleAllergyDuplicateError(error);
    }
  }

  async delete(activeOrganizationId: string | null, allergyId: string): Promise<void> {
    await checkAllergyAccess(this.db, allergyId, activeOrganizationId);

    const [deleted] = await this.db
      .delete(allergy)
      .where(eq(allergy.id, allergyId))
      .returning({ id: allergy.id });

    if (!deleted) {
      throw new NotFoundException('Allergy not found', 'ALLERGY_NOT_FOUND');
    }
  }

  async getPatientAllergies(
    activeOrganizationId: string | null,
    patientId: string
  ): Promise<{ data: PatientAllergyResponse[] }> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const results = await this.db
      .select({
        id: patientAllergy.id,
        allergyId: patientAllergy.allergyId,
        name: allergy.name,
        description: allergy.description,
        dangerLevel: allergy.dangerLevel,
      })
      .from(patientAllergy)
      .innerJoin(allergy, eq(patientAllergy.allergyId, allergy.id))
      .where(
        and(
          eq(patientAllergy.patientId, patientId),
          eq(patientAllergy.organizationId, organizationId)
        )
      )
      .orderBy(asc(allergy.dangerLevel), asc(allergy.name));

    return { data: results };
  }

  async assignToPatient(
    activeOrganizationId: string | null,
    patientId: string,
    allergyIds: string[]
  ): Promise<{ data: PatientAllergyResponse[] }> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    await this.db.transaction(async (tx) => {
      await tx
        .delete(patientAllergy)
        .where(
          and(
            eq(patientAllergy.patientId, patientId),
            eq(patientAllergy.organizationId, organizationId)
          )
        );

      if (allergyIds.length > 0) {
        const existingAllergies = await tx
          .select({ id: allergy.id })
          .from(allergy)
          .where(and(eq(allergy.organizationId, organizationId), inArray(allergy.id, allergyIds)));

        const validIds = new Set(existingAllergies.map((a) => a.id));

        const values = allergyIds
          .filter((id) => validIds.has(id))
          .map((allergyId) => ({
            patientId,
            allergyId,
            organizationId,
          }));

        if (values.length > 0) {
          await tx.insert(patientAllergy).values(values);
        }
      }
    });

    return this.getPatientAllergies(activeOrganizationId, patientId);
  }

  async removeFromPatient(
    activeOrganizationId: string | null,
    patientId: string,
    allergyId: string
  ): Promise<void> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const [deleted] = await this.db
      .delete(patientAllergy)
      .where(
        and(
          eq(patientAllergy.patientId, patientId),
          eq(patientAllergy.allergyId, allergyId),
          eq(patientAllergy.organizationId, organizationId)
        )
      )
      .returning({ id: patientAllergy.id });

    if (!deleted) {
      throw new NotFoundException('Patient allergy not found', 'PATIENT_ALLERGY_NOT_FOUND');
    }
  }
}
