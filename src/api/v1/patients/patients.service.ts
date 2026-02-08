import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  allergy,
  appointment,
  dentist,
  member,
  patient,
  patientAllergy,
  toothTreatment,
  treatment,
  user,
  visit,
} from '../../../db/schema';
import { deleteFutureAppointmentsForPatient } from '../../../lib/appointment-archival';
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
  PatientDentist,
  PatientQueryFilters,
  PatientResponse,
  PatientStatus,
  PatientSummary,
  ToothHistoryItem,
  ToothHistoryQuery,
  UpdatePatientInput,
} from './patients.schema';

export class PatientsService {
  constructor(private db: Database) {}

  private get lastVisitStatusExpr() {
    return sql<'draft' | 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | null>`(
      SELECT ${visit.status} FROM ${visit}
      WHERE ${visit.patientId} = ${patient.id}
      ORDER BY ${visit.createdAt} DESC
      LIMIT 1
    )`;
  }

  private get dashboardStatusExpr() {
    const lastStatus = this.lastVisitStatusExpr;
    return sql<PatientStatus>`(
      CASE
        WHEN ${patient.isActive} = false THEN 'inactive'
        WHEN ${lastStatus} = 'completed' THEN 'completed'
        WHEN ${lastStatus} IN ('draft', 'scheduled') THEN 'followUp'
        WHEN ${lastStatus} = 'in_progress' THEN 'active'
        ELSE 'inactive'
      END
    )`;
  }

  private get lastVisitAtExpr() {
    return sql<Date | null>`(
      SELECT ${appointment.startTime} FROM ${appointment}
      WHERE ${appointment.patientId} = ${patient.id}
        AND ${appointment.status} = 'completed'
        AND ${appointment.startTime} < NOW()
      ORDER BY ${appointment.startTime} DESC
      LIMIT 1
    )`;
  }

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
          isActive: input.isActive ?? true,
        })
        .returning();

      if (!newPatient) {
        throw new BadRequestException('Failed to create patient');
      }

      return {
        ...this.serializePatient(newPatient),
        totalPaid: 0,
        totalUnpaid: 0,
        lastVisitTitle: null,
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

    if (query.search) {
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
    }

    if (query.primaryDentistId) {
      conditions.push(eq(patient.primaryDentistId, query.primaryDentistId));
    }

    if (query.isActive !== undefined) {
      conditions.push(eq(patient.isActive, query.isActive));
    }

    if (query.status) {
      conditions.push(sql`${this.dashboardStatusExpr} = ${query.status}`);
    }

    const whereClause = and(...conditions);

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const totalPaidSortExpr = sql<number>`COALESCE((
      SELECT SUM(p.amount) FROM payment p
      INNER JOIN invoice i ON i.id = p.invoice_id
      WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
    ), 0)::integer`;
    const totalInvoicedSortExpr = sql<number>`COALESCE((
      SELECT SUM(i.total_amount) FROM invoice i
      WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
    ), 0)::integer`;

    const sortFieldMap = {
      createdAt: patient.createdAt,
      firstName: patient.firstName,
      lastName: patient.lastName,
      phone: patient.phone,
      totalPaid: totalPaidSortExpr,
      totalUnpaid: sql`(${totalInvoicedSortExpr} - ${totalPaidSortExpr})`,
      status: this.dashboardStatusExpr,
      lastVisitAt: this.lastVisitAtExpr,
    } as const;

    const totalPaidExpr = totalPaidSortExpr.as('total_paid');
    const totalInvoicedExpr = totalInvoicedSortExpr.as('total_invoiced');
    const lastVisitTitleExpr = sql<string | null>`(
      SELECT ${visit.title} FROM ${visit}
      WHERE ${visit.patientId} = "patient"."id"
      ORDER BY ${visit.createdAt} DESC
      LIMIT 1
    )`.as('last_visit_title');
    const dashboardStatusSelect = this.dashboardStatusExpr.as('status');

    const baseQuery = this.db
      .select({
        patient: patient,
        totalPaid: totalPaidExpr,
        totalInvoiced: totalInvoicedExpr,
        lastVisitTitle: lastVisitTitleExpr,
        status: dashboardStatusSelect,
      })
      .from(patient)
      .where(whereClause);

    const orderByField = sortFieldMap[sortBy];
    const orderedQuery = baseQuery.orderBy(sortDir(orderByField));

    const [patientsWithFinancials, totalResult] = await Promise.all([
      orderedQuery.limit(limit).offset(offset),
      this.db.select({ count: count() }).from(patient).where(whereClause),
    ]);

    const serializedPatients = patientsWithFinancials.map((row) => ({
      ...this.serializePatient(row.patient),
      totalPaid: Number(row.totalPaid),
      totalUnpaid: Number(row.totalInvoiced) - Number(row.totalPaid),
      lastVisitTitle: row.lastVisitTitle ?? null,
      status: row.status,
    }));
    const total = totalResult[0]?.count ?? 0;
    const result = createPaginatedResponse(serializedPatients, total, page, limit);

    if (query.mustInclude) {
      const mustIncludeIds = query.mustInclude
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id.length > 0);

      if (mustIncludeIds.length > 0) {
        const existingIds = new Set(result.data.map((p) => p.id));
        const missingIds = mustIncludeIds.filter((id) => !existingIds.has(id));

        if (missingIds.length > 0) {
          const missingPatientsRaw = await this.db
            .select({
              patient: patient,
              totalPaid: sql<number>`COALESCE((
                SELECT SUM(p.amount) FROM payment p
                INNER JOIN invoice i ON i.id = p.invoice_id
                WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
              ), 0)::integer`.as('total_paid'),
              totalInvoiced: sql<number>`COALESCE((
                SELECT SUM(i.total_amount) FROM invoice i
                WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
              ), 0)::integer`.as('total_invoiced'),
              lastVisitTitle: sql<string | null>`(
                SELECT ${visit.title} FROM ${visit}
                WHERE ${visit.patientId} = "patient"."id"
                ORDER BY ${visit.createdAt} DESC
                LIMIT 1
              )`.as('last_visit_title'),
              status: this.dashboardStatusExpr.as('status'),
            })
            .from(patient)
            .where(
              and(
                eq(patient.organizationId, organizationId),
                inArray(patient.id, missingIds)
              )
            );

          const missingPatients = missingPatientsRaw.map((row) => ({
            ...this.serializePatient(row.patient),
            totalPaid: Number(row.totalPaid),
            totalUnpaid: Number(row.totalInvoiced) - Number(row.totalPaid),
            lastVisitTitle: row.lastVisitTitle ?? null,
            status: row.status,
          }));

          result.data.push(...missingPatients);
        }
      }
    }

    const allPatientIds = result.data.map((p) => p.id);
    if (allPatientIds.length > 0) {
      const allergyRows = await this.db
        .select({
          id: patientAllergy.id,
          patientId: patientAllergy.patientId,
          allergyId: patientAllergy.allergyId,
          name: allergy.name,
          description: allergy.description,
          dangerLevel: allergy.dangerLevel,
        })
        .from(patientAllergy)
        .innerJoin(allergy, eq(patientAllergy.allergyId, allergy.id))
        .where(inArray(patientAllergy.patientId, allPatientIds))
        .orderBy(asc(allergy.dangerLevel), asc(allergy.name));

      const allergyMap = new Map<string, typeof allergyRows>();
      for (const row of allergyRows) {
        const existing = allergyMap.get(row.patientId) ?? [];
        existing.push(row);
        allergyMap.set(row.patientId, existing);
      }

      result.data = result.data.map((p) => {
        const patientAllergies = (allergyMap.get(p.id) ?? []).map((a) => ({
          id: a.id,
          allergyId: a.allergyId,
          name: a.name,
          description: a.description,
          dangerLevel: a.dangerLevel,
        }));
        return {
          ...p,
          allergies: patientAllergies,
          hasDangerAllergy: patientAllergies.some((a) => a.dangerLevel === 'danger'),
        };
      });
    }

    return result;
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
      const searchCondition = buildSearchCondition(query.search, [
        patient.firstName,
        patient.lastName,
        patient.customId,
      ]);
      if (searchCondition) {
        conditions.push(searchCondition);
      }
    }

    if (query.primaryDentistId) {
      conditions.push(eq(patient.primaryDentistId, query.primaryDentistId));
    }

    if (query.isActive !== undefined) {
      conditions.push(eq(patient.isActive, query.isActive));
    }

    if (query.status) {
      conditions.push(sql`${this.dashboardStatusExpr} = ${query.status}`);
    }

    const whereClause = and(...conditions);
    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';
    const totalPaidExpr = sql<number>`COALESCE((
      SELECT SUM(p.amount) FROM payment p
      INNER JOIN invoice i ON i.id = p.invoice_id
      WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
    ), 0)::integer`;
    const totalInvoicedExpr = sql<number>`COALESCE((
      SELECT SUM(i.total_amount) FROM invoice i
      WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
    ), 0)::integer`;
    const totalUnpaidExpr = sql<number>`(${totalInvoicedExpr} - ${totalPaidExpr})`;
    const sortFieldMap = {
      createdAt: patient.createdAt,
      firstName: patient.firstName,
      lastName: patient.lastName,
      phone: patient.phone,
      totalPaid: totalPaidExpr,
      totalUnpaid: totalUnpaidExpr,
      status: this.dashboardStatusExpr,
      lastVisitAt: this.lastVisitAtExpr,
    } as const;
    const orderByField = sortFieldMap[sortBy];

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
        .orderBy(sortDir(orderByField)),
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
        totalPaid: sql<number>`COALESCE((
          SELECT SUM(p.amount) FROM payment p
          INNER JOIN invoice i ON i.id = p.invoice_id
          WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
        ), 0)::integer`.as('total_paid'),
        totalInvoiced: sql<number>`COALESCE((
          SELECT SUM(i.total_amount) FROM invoice i
          WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
        ), 0)::integer`.as('total_invoiced'),
        lastVisitTitle: sql<string | null>`(
          SELECT ${visit.title} FROM ${visit}
          WHERE ${visit.patientId} = "patient"."id"
          ORDER BY ${visit.createdAt} DESC
          LIMIT 1
        )`.as('last_visit_title'),
        status: this.dashboardStatusExpr.as('status'),
      })
      .from(patient)
      .where(eq(patient.id, patientId));

    if (!result) {
      throw new NotFoundException('Patient not found');
    }

    const patientAllergies = await this.db
      .select({
        id: patientAllergy.id,
        allergyId: patientAllergy.allergyId,
        name: allergy.name,
        description: allergy.description,
        dangerLevel: allergy.dangerLevel,
      })
      .from(patientAllergy)
      .innerJoin(allergy, eq(patientAllergy.allergyId, allergy.id))
      .where(eq(patientAllergy.patientId, patientId))
      .orderBy(asc(allergy.dangerLevel), asc(allergy.name));

    const hasDangerAllergy = patientAllergies.some((a) => a.dangerLevel === 'danger');

    return {
      ...this.serializePatient(result.patient),
      totalPaid: Number(result.totalPaid),
      totalUnpaid: Number(result.totalInvoiced) - Number(result.totalPaid),
      lastVisitTitle: result.lastVisitTitle,
      status: result.status,
      allergies: patientAllergies,
      hasDangerAllergy,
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

    if (input.isActive !== undefined) {
      updateData.isActive = input.isActive;
    }

    try {
      const [updatedPatient] = await this.db
        .update(patient)
        .set(updateData)
        .where(eq(patient.id, patientId))
        .returning();

      if (!updatedPatient) {
        throw new BadRequestException('Failed to update patient');
      }

      const [postUpdateData] = await this.db
        .select({
          totalPaid: sql<number>`COALESCE((
            SELECT SUM(p.amount) FROM payment p
            INNER JOIN invoice i ON i.id = p.invoice_id
            WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
          ), 0)::integer`.as('total_paid'),
          totalInvoiced: sql<number>`COALESCE((
            SELECT SUM(i.total_amount) FROM invoice i
            WHERE i.patient_id = "patient"."id" AND i.status != 'cancelled'
          ), 0)::integer`.as('total_invoiced'),
          lastVisitTitle: sql<string | null>`(
            SELECT ${visit.title} FROM ${visit}
            WHERE ${visit.patientId} = "patient"."id"
            ORDER BY ${visit.createdAt} DESC
            LIMIT 1
          )`.as('last_visit_title'),
        })
        .from(patient)
        .where(eq(patient.id, patientId));

      return {
        ...this.serializePatient(updatedPatient),
        totalPaid: Number(postUpdateData?.totalPaid ?? 0),
        totalUnpaid:
          Number(postUpdateData?.totalInvoiced ?? 0) - Number(postUpdateData?.totalPaid ?? 0),
        lastVisitTitle: postUpdateData?.lastVisitTitle ?? null,
      };
    } catch (error) {
      return handlePatientDuplicateError(error);
    }
  }

  async deletePatient(activeOrganizationId: string | null, patientId: string): Promise<void> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkPatientAccess(this.db, patientId, organizationId);

    await this.db.transaction(async (tx) => {
      await deleteFutureAppointmentsForPatient(tx, organizationId, patientId);

      await tx
        .update(patient)
        .set({ isActive: false })
        .where(and(eq(patient.id, patientId), eq(patient.organizationId, organizationId)));
    });
  }

  async restorePatient(
    activeOrganizationId: string | null,
    patientId: string
  ): Promise<PatientResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const [updatedPatient] = await this.db
      .update(patient)
      .set({ isActive: true })
      .where(and(eq(patient.id, patientId), eq(patient.organizationId, organizationId)))
      .returning();

    if (!updatedPatient) {
      throw new NotFoundException('Patient not found');
    }

    const [[financialData], [treatmentData]] = await Promise.all([
      this.db
        .select({
          totalPaid: sql<number>`COALESCE((
            SELECT SUM(p.amount) FROM payment p
            INNER JOIN invoice i ON i.id = p.invoice_id
            WHERE i.patient_id = ${patientId} AND i.status != 'cancelled'
          ), 0)::integer`.as('total_paid'),
          totalInvoiced: sql<number>`COALESCE((
            SELECT SUM(i.total_amount) FROM invoice i
            WHERE i.patient_id = ${patientId} AND i.status != 'cancelled'
          ), 0)::integer`.as('total_invoiced'),
        })
        .from(sql`(SELECT 1) AS _dummy`),
      this.db
        .select({ title: visit.title })
        .from(visit)
        .where(eq(visit.patientId, patientId))
        .orderBy(desc(visit.createdAt))
        .limit(1),
    ]);

    return {
      ...this.serializePatient(updatedPatient),
      totalPaid: Number(financialData?.totalPaid ?? 0),
      totalUnpaid:
        Number(financialData?.totalInvoiced ?? 0) - Number(financialData?.totalPaid ?? 0),
      lastVisitTitle: treatmentData?.title ?? null,
    };
  }

  async getToothHistory(
    activeOrganizationId: string | null,
    patientId: string,
    query: ToothHistoryQuery
  ): Promise<{ data: ToothHistoryItem[] }> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkPatientAccess(this.db, patientId, organizationId);

    const conditions = [
      eq(visit.patientId, patientId),
      eq(toothTreatment.organizationId, organizationId),
    ];

    if (query.toothNumber) {
      conditions.push(eq(toothTreatment.toothNumber, query.toothNumber));
    }

    const rows = await this.db
      .select({
        toothNumber: toothTreatment.toothNumber,
        treatmentId: treatment.id,
        treatmentName: treatment.name,
        treatmentCode: treatment.code,
        treatmentColor: treatment.color,
        treatmentIsActive: treatment.isActive,
        visitId: visit.id,
        visitTitle: visit.title,
        visitScheduledAt: visit.scheduledAt,
        visitCompletedAt: visit.completedAt,
        createdAt: toothTreatment.createdAt,
      })
      .from(toothTreatment)
      .innerJoin(visit, eq(toothTreatment.visitId, visit.id))
      .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
      .where(and(...conditions))
      .orderBy(desc(toothTreatment.createdAt));

    const toothHistory: ToothHistoryItem[] = rows.map((row) => ({
      toothNumber: row.toothNumber,
      treatment: {
        id: row.treatmentId,
        name: row.treatmentName,
        code: row.treatmentCode,
        color: row.treatmentColor,
        isActive: row.treatmentIsActive,
      },
      visitId: row.visitId,
      visitTitle: row.visitTitle,
      scheduledAt: row.visitScheduledAt?.toISOString() ?? null,
      completedAt: row.visitCompletedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    }));

    return { data: toothHistory };
  }

  async getPatientDentists(
    activeOrganizationId: string | null,
    patientId: string
  ): Promise<PatientDentist[]> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);

    const dentists = await this.db
      .selectDistinctOn([dentist.id], {
        id: dentist.id,
        odId: member.userId,
        specialization: dentist.specialization,
        color: dentist.color,
        userName: user.name,
        userImage: user.image,
      })
      .from(appointment)
      .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
      .innerJoin(member, eq(dentist.memberId, member.id))
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(appointment.patientId, patientId));

    return dentists.map((d) => ({
      id: d.id,
      userId: d.odId,
      specialization: d.specialization,
      color: d.color,
      user: {
        id: d.odId,
        name: d.userName,
        image: d.userImage,
      },
    }));
  }

  private serializePatient(p: typeof patient.$inferSelect): PatientResponse {
    return {
      ...p,
      dateOfBirth: p.dateOfBirth || null,
      age: calculateAge(p.dateOfBirth),
      totalPaid: 0,
      totalUnpaid: 0,
      lastVisitTitle: null,
    };
  }
}
