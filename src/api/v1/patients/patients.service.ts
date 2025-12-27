import { and, count, eq, ilike, or } from 'drizzle-orm';

import type { Database } from '../../../db';
import { patient } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkSubscriptionLimit, type SubscriptionCache } from '../../../lib/subscription-limits';
import {
  calculateAge,
  checkPatientAccess,
  ensureOrganizationAccess,
  handlePatientDuplicateError,
} from './patients.helpers';
import type {
  CreatePatientInput,
  PatientQueryFilters,
  PatientResponse,
  PatientSummary,
  UpdatePatientInput,
} from './patients.schema';

export class PatientsService {
  constructor(private db: Database) {}

  async createPatient(
    activeOrganizationId: string | null,
    input: CreatePatientInput,
    cache?: SubscriptionCache
  ): Promise<PatientResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkSubscriptionLimit(this.db, organizationId, 'patients', cache);

    try {
      const [newPatient] = await this.db
        .insert(patient)
        .values({
          customId: input.customId || null,
          firstName: input.firstName,
          lastName: input.lastName,
          dateOfBirth: input.dateOfBirth ? input.dateOfBirth.toISOString().split('T')[0] : null,
          gender: input.gender || null,
          email: input.email || null,
          phone: input.phone || null,
          address: input.address || null,
          city: input.city || null,
          state: input.state || null,
          postalCode: input.postalCode || null,
          country: input.country || null,
          photoUrl: input.photoUrl || null,
          notes: input.notes || null,
          primaryDentistId: input.primaryDentistId || null,
          organizationId,
        })
        .returning();

      if (!newPatient) {
        throw new BadRequestException('Failed to create patient');
      }

      return this.serializePatient(newPatient);
    } catch (error) {
      return handlePatientDuplicateError(error);
    }
  }

  async getPatients(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: PatientQueryFilters
  ): Promise<PaginatedResponse<PatientResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const conditions = [eq(patient.organizationId, organizationId)];

    if (query.search) {
      conditions.push(
        or(
          ilike(patient.firstName, `%${query.search}%`),
          ilike(patient.lastName, `%${query.search}%`),
          ilike(patient.email, `%${query.search}%`),
          ilike(patient.phone, `%${query.search}%`),
          ilike(patient.customId, `%${query.search}%`)
        )!
      );
    }

    if (query.primaryDentistId) {
      conditions.push(eq(patient.primaryDentistId, query.primaryDentistId));
    }

    const whereClause = and(...conditions);

    const [patients, totalResult] = await Promise.all([
      this.db.query.patient.findMany({
        where: whereClause,
        limit,
        offset,
        orderBy: (patients, { desc }) => [desc(patients.createdAt)],
      }),
      this.db.select({ count: count() }).from(patient).where(whereClause),
    ]);

    const serializedPatients = patients.map((p) => this.serializePatient(p));
    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(serializedPatients, total, page, limit);
  }

  async getPatientsSummary(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: PatientQueryFilters
  ): Promise<PaginatedResponse<PatientSummary>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const conditions = [eq(patient.organizationId, organizationId)];

    if (query.search) {
      conditions.push(
        or(
          ilike(patient.firstName, `%${query.search}%`),
          ilike(patient.lastName, `%${query.search}%`),
          ilike(patient.customId, `%${query.search}%`)
        )!
      );
    }

    const whereClause = and(...conditions);

    const [patients, totalResult] = await Promise.all([
      this.db
        .select({
          id: patient.id,
          customId: patient.customId,
          firstName: patient.firstName,
          lastName: patient.lastName,
          photoUrl: patient.photoUrl,
        })
        .from(patient)
        .where(whereClause)
        .limit(limit)
        .offset(offset)
        .orderBy(patient.firstName, patient.lastName),
      this.db.select({ count: count() }).from(patient).where(whereClause),
    ]);

    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(patients, total, page, limit);
  }

  async getPatient(
    activeOrganizationId: string | null,
    patientId: string
  ): Promise<PatientResponse> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);

    const existingPatient = await this.db.query.patient.findFirst({
      where: (patients, { eq }) => eq(patients.id, patientId),
    });

    if (!existingPatient) {
      throw new NotFoundException('Patient not found');
    }

    return this.serializePatient(existingPatient);
  }

  async updatePatient(
    activeOrganizationId: string | null,
    patientId: string,
    input: UpdatePatientInput
  ): Promise<PatientResponse> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);

    const nullableFields: (keyof UpdatePatientInput)[] = [
      'customId',
      'gender',
      'email',
      'phone',
      'address',
      'city',
      'state',
      'postalCode',
      'country',
      'photoUrl',
      'notes',
      'primaryDentistId',
    ];

    const updateData = pickDefinedFields(
      {
        ...input,
        dateOfBirth: input.dateOfBirth
          ? input.dateOfBirth.toISOString().split('T')[0]
          : input.dateOfBirth === null
            ? null
            : undefined,
      },
      nullableFields
    );

    try {
      const [updatedPatient] = await this.db
        .update(patient)
        .set(updateData)
        .where(eq(patient.id, patientId))
        .returning();

      if (!updatedPatient) {
        throw new BadRequestException('Failed to update patient');
      }

      return this.serializePatient(updatedPatient);
    } catch (error) {
      return handlePatientDuplicateError(error);
    }
  }

  async deletePatient(activeOrganizationId: string | null, patientId: string): Promise<void> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);
    await this.db.delete(patient).where(eq(patient.id, patientId));
  }

  private serializePatient(p: typeof patient.$inferSelect): PatientResponse {
    return {
      ...p,
      dateOfBirth: p.dateOfBirth || null,
      age: calculateAge(p.dateOfBirth),
    };
  }
}
