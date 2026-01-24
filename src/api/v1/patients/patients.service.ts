import { and, count, desc, eq, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import { invoice, patient, treatmentPlan } from '../../../db/schema';
import {
  cleanupEmptyInvoices,
  cleanupEmptyTreatmentPlans,
  deleteFutureUnpaidProcedures,
  findFuturePaidProcedures,
} from '../../../lib/deletion-helpers';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import { buildSearchCondition } from '../../../lib/filters';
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

      return {
        ...this.serializePatient(newPatient),
        totalPaid: 0,
        totalUnpaid: 0,
        lastTreatmentTitle: null,
      };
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
    const searchCondition = buildSearchCondition(query.search, [
      patient.firstName,
      patient.lastName,
      patient.email,
      patient.phone,
      patient.customId,
    ]);
    if (searchCondition) {
      conditions.push(searchCondition);
    }
    if (query.primaryDentistId) {
      conditions.push(eq(patient.primaryDentistId, query.primaryDentistId));
    }
    const whereClause = and(...conditions);

    const [patientsWithFinancials, totalResult] = await Promise.all([
      this.db
        .select({
          patient: patient,
          totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
          totalInvoiced: sql<number>`COALESCE(${sum(invoice.totalAmount)}, 0)::integer`.as('total_invoiced'),
          lastTreatmentTitle: sql<string | null>`(
            SELECT ${treatmentPlan.title} FROM ${treatmentPlan}
            WHERE ${treatmentPlan.patientId} = ${patient.id}
            ORDER BY ${treatmentPlan.createdAt} DESC
            LIMIT 1
          )`.as('last_treatment_title'),
        })
        .from(patient)
        .leftJoin(
          invoice,
          and(eq(invoice.patientId, patient.id), sql`${invoice.status} != 'cancelled'`)
        )
        .where(whereClause)
        .groupBy(patient.id)
        .orderBy(desc(patient.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(patient).where(whereClause),
    ]);

    const serializedPatients = patientsWithFinancials.map((row) => ({
      ...this.serializePatient(row.patient),
      totalPaid: Number(row.totalPaid),
      totalUnpaid: Number(row.totalInvoiced) - Number(row.totalPaid),
      lastTreatmentTitle: row.lastTreatmentTitle,
    }));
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
    const searchCondition = buildSearchCondition(query.search, [
      patient.firstName,
      patient.lastName,
      patient.customId,
    ]);
    if (searchCondition) {
      conditions.push(searchCondition);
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
        .orderBy(desc(patient.createdAt)),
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

    const [result] = await this.db
      .select({
        patient: patient,
        totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
        totalInvoiced: sql<number>`COALESCE(${sum(invoice.totalAmount)}, 0)::integer`.as('total_invoiced'),
        lastTreatmentTitle: sql<string | null>`(
          SELECT ${treatmentPlan.title} FROM ${treatmentPlan}
          WHERE ${treatmentPlan.patientId} = ${patient.id}
          ORDER BY ${treatmentPlan.createdAt} DESC
          LIMIT 1
        )`.as('last_treatment_title'),
      })
      .from(patient)
      .leftJoin(
        invoice,
        and(eq(invoice.patientId, patient.id), sql`${invoice.status} != 'cancelled'`)
      )
      .where(eq(patient.id, patientId))
      .groupBy(patient.id);

    if (!result) {
      throw new NotFoundException('Patient not found');
    }

    return {
      ...this.serializePatient(result.patient),
      totalPaid: Number(result.totalPaid),
      totalUnpaid: Number(result.totalInvoiced) - Number(result.totalPaid),
      lastTreatmentTitle: result.lastTreatmentTitle,
    };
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

      const [[financialData], [treatmentData]] = await Promise.all([
        this.db
          .select({
            totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
            totalInvoiced: sql<number>`COALESCE(${sum(invoice.totalAmount)}, 0)::integer`.as('total_invoiced'),
          })
          .from(invoice)
          .where(and(eq(invoice.patientId, patientId), sql`${invoice.status} != 'cancelled'`)),
        this.db
          .select({ title: treatmentPlan.title })
          .from(treatmentPlan)
          .where(eq(treatmentPlan.patientId, patientId))
          .orderBy(desc(treatmentPlan.createdAt))
          .limit(1),
      ]);

      return {
        ...this.serializePatient(updatedPatient),
        totalPaid: Number(financialData?.totalPaid ?? 0),
        totalUnpaid: Number(financialData?.totalInvoiced ?? 0) - Number(financialData?.totalPaid ?? 0),
        lastTreatmentTitle: treatmentData?.title ?? null,
      };
    } catch (error) {
      return handlePatientDuplicateError(error);
    }
  }

  async deletePatient(activeOrganizationId: string | null, patientId: string): Promise<void> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);
    const paidFutureProcedures = await findFuturePaidProcedures(this.db, 'patient', patientId);
    if (paidFutureProcedures.length > 0) {
      throw new BadRequestException(
        'Cannot delete patient with future paid procedures. Refund or remove them first.'
      );
    }
    await this.db.transaction(async (tx) => {
      const affectedPlanIds = await deleteFutureUnpaidProcedures(tx, 'patient', patientId);
      const deletedPlanIds = await cleanupEmptyTreatmentPlans(tx, affectedPlanIds);
      if (deletedPlanIds.length > 0) {
        await cleanupEmptyInvoices(tx, { treatmentPlanIds: deletedPlanIds, patientId });
      }
      await cleanupEmptyInvoices(tx, { patientId });
      await tx.delete(patient).where(eq(patient.id, patientId));
    });
  }

  private serializePatient(p: typeof patient.$inferSelect): PatientResponse {
    return {
      ...p,
      dateOfBirth: p.dateOfBirth || null,
      age: calculateAge(p.dateOfBirth),
    };
  }
}
