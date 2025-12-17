import { and, count, eq, ilike, or } from 'drizzle-orm';

import type { Database } from '../../../db';
import { patient } from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { checkSubscriptionLimit } from '../../../lib/subscription-limits';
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
    input: CreatePatientInput
  ): Promise<PatientResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkSubscriptionLimit(this.db, organizationId, 'patients');

    try {
      const [newPatient] = await this.db
        .insert(patient)
        .values({
          customId: input.customId || null,
          firstName: input.firstName,
          lastName: input.lastName,
          dateOfBirth: input.dateOfBirth || null,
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

      return this.serializePatient(newPatient!);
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

    return this.serializePatient(existingPatient!);
  }

  async updatePatient(
    activeOrganizationId: string | null,
    patientId: string,
    input: UpdatePatientInput
  ): Promise<PatientResponse> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);

    try {
      const [updatedPatient] = await this.db
        .update(patient)
        .set({
          ...(input.customId !== undefined && { customId: input.customId || null }),
          ...(input.firstName !== undefined && { firstName: input.firstName }),
          ...(input.lastName !== undefined && { lastName: input.lastName }),
          ...(input.dateOfBirth !== undefined && { dateOfBirth: input.dateOfBirth || null }),
          ...(input.gender !== undefined && { gender: input.gender || null }),
          ...(input.email !== undefined && { email: input.email || null }),
          ...(input.phone !== undefined && { phone: input.phone || null }),
          ...(input.address !== undefined && { address: input.address || null }),
          ...(input.city !== undefined && { city: input.city || null }),
          ...(input.state !== undefined && { state: input.state || null }),
          ...(input.postalCode !== undefined && { postalCode: input.postalCode || null }),
          ...(input.country !== undefined && { country: input.country || null }),
          ...(input.photoUrl !== undefined && { photoUrl: input.photoUrl || null }),
          ...(input.notes !== undefined && { notes: input.notes || null }),
          ...(input.primaryDentistId !== undefined && {
            primaryDentistId: input.primaryDentistId || null,
          }),
        })
        .where(eq(patient.id, patientId))
        .returning();

      return this.serializePatient(updatedPatient!);
    } catch (error) {
      return handlePatientDuplicateError(error);
    }
  }

  async deletePatient(activeOrganizationId: string | null, patientId: string): Promise<void> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);
    await this.db.delete(patient).where(eq(patient.id, patientId));
  }

  private serializePatient(p: typeof patient.$inferSelect): PatientResponse {
    const serialized = serializeModel(p);
    return {
      ...serialized,
      dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().split('T')[0] : null,
      age: calculateAge(p.dateOfBirth),
    };
  }
}
