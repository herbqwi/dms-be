import { and, asc, count, desc, eq, ilike, or, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, invoice, patient, treatmentPlan, user } from '../../../db/schema';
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

  private get lastTreatmentStatusExpr() {
    return sql<'pending' | 'in_progress' | 'completed' | 'cancelled' | null>`(
      SELECT ${treatmentPlan.status} FROM ${treatmentPlan}
      WHERE ${treatmentPlan.patientId} = ${patient.id}
      ORDER BY ${treatmentPlan.createdAt} DESC
      LIMIT 1
    )`;
  }

  private get dashboardStatusExpr() {
    const lastStatus = this.lastTreatmentStatusExpr;
    return sql<PatientStatus>`(
      CASE
        WHEN ${patient.isActive} = false THEN 'inactive'
        WHEN ${lastStatus} = 'completed' THEN 'completed'
        WHEN ${lastStatus} = 'pending' THEN 'followUp'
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

    if (query.isActive !== undefined) {
      conditions.push(eq(patient.isActive, query.isActive));
    }

    if (query.status) {
      conditions.push(sql`${this.dashboardStatusExpr} = ${query.status}`);
    }

    const whereClause = and(...conditions);

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const sortFieldMap = {
      createdAt: patient.createdAt,
      firstName: patient.firstName,
      lastName: patient.lastName,
      phone: patient.phone,
      totalPaid: sql`total_paid`,
      totalUnpaid: sql`(total_invoiced - total_paid)`,
      status: this.dashboardStatusExpr,
      lastVisitAt: this.lastVisitAtExpr,
    } as const;

    const totalPaidExpr = sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as(
      'total_paid'
    );
    const totalInvoicedExpr = sql<number>`COALESCE(${sum(invoice.totalAmount)}, 0)::integer`.as(
      'total_invoiced'
    );
    const lastTreatmentTitleExpr = sql<string | null>`(
      SELECT ${treatmentPlan.title} FROM ${treatmentPlan}
      WHERE ${treatmentPlan.patientId} = ${patient.id}
      ORDER BY ${treatmentPlan.createdAt} DESC
      LIMIT 1
    )`.as('last_treatment_title');
    const dashboardStatusSelect = this.dashboardStatusExpr.as('status');

    const baseQuery = this.db
      .select({
        patient: patient,
        totalPaid: totalPaidExpr,
        totalInvoiced: totalInvoicedExpr,
        lastTreatmentTitle: lastTreatmentTitleExpr,
        status: dashboardStatusSelect,
      })
      .from(patient)
      .leftJoin(
        invoice,
        and(eq(invoice.patientId, patient.id), sql`${invoice.status} != 'cancelled'`)
      )
      .where(whereClause)
      .groupBy(patient.id);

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
      lastTreatmentTitle: row.lastTreatmentTitle ?? null,
      status: row.status,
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

    if (query.search) {
      conditions.push(
        or(
          ilike(patient.firstName, `%${query.search}%`),
          ilike(patient.lastName, `%${query.search}%`),
          ilike(patient.customId, `%${query.search}%`)
        )!
      );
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
    const totalPaidExpr = sql<number>`COALESCE(
      (SELECT SUM(${invoice.paidAmount}) FROM ${invoice}
      WHERE ${invoice.patientId} = ${patient.id}
        AND ${invoice.status} != 'cancelled'), 0
    )::integer`;
    const totalInvoicedExpr = sql<number>`COALESCE(
      (SELECT SUM(${invoice.totalAmount}) FROM ${invoice}
      WHERE ${invoice.patientId} = ${patient.id}
        AND ${invoice.status} != 'cancelled'), 0
    )::integer`;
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
        totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
        totalInvoiced: sql<number>`COALESCE(${sum(invoice.totalAmount)}, 0)::integer`.as(
          'total_invoiced'
        ),
        lastTreatmentTitle: sql<string | null>`(
          SELECT ${treatmentPlan.title} FROM ${treatmentPlan}
          WHERE ${treatmentPlan.patientId} = ${patient.id}
          ORDER BY ${treatmentPlan.createdAt} DESC
          LIMIT 1
        )`.as('last_treatment_title'),
        status: this.dashboardStatusExpr.as('status'),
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
      status: result.status,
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
          totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
          totalInvoiced: sql<number>`COALESCE(${sum(invoice.totalAmount)}, 0)::integer`.as(
            'total_invoiced'
          ),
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

      return {
        ...this.serializePatient(updatedPatient),
        totalPaid: Number(postUpdateData?.totalPaid ?? 0),
        totalUnpaid:
          Number(postUpdateData?.totalInvoiced ?? 0) - Number(postUpdateData?.totalPaid ?? 0),
        lastTreatmentTitle: postUpdateData?.lastTreatmentTitle ?? null,
      };
    } catch (error) {
      return handlePatientDuplicateError(error);
    }
  }

  async deletePatient(activeOrganizationId: string | null, patientId: string): Promise<void> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);
    await this.db.delete(patient).where(eq(patient.id, patientId));
  }

  async getToothHistory(
    activeOrganizationId: string | null,
    patientId: string,
    query: ToothHistoryQuery
  ): Promise<{ data: ToothHistoryItem[] }> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);

    const toothNumberFilter = query.toothNumber;

    const rows = await this.db.execute<{
      tooth_number: number;
      status: string;
      comment: string | null;
      procedure_name: string;
      procedure_id: string;
      treatment_plan_id: string;
      treatment_plan_title: string;
      scheduled_at: string | null;
      completed_at: string | null;
      created_at: string;
    }>(sql`
      SELECT
        (t.value->>'toothNumber')::int AS tooth_number,
        t.value->>'status' AS status,
        t.value->>'comment' AS comment,
        tp.name AS procedure_name,
        tp.id AS procedure_id,
        tpl.id AS treatment_plan_id,
        tpl.title AS treatment_plan_title,
        tp.scheduled_at::text AS scheduled_at,
        CASE WHEN tp.status = 'completed' THEN tp.created_at::text ELSE NULL END AS completed_at,
        tp.created_at::text AS created_at
      FROM treatment_procedure tp
      INNER JOIN treatment_plan tpl ON tpl.id = tp.treatment_plan_id
      CROSS JOIN LATERAL jsonb_each(tp.teeth_data) AS t(key, value)
      WHERE tpl.patient_id = ${patientId}
        AND tp.teeth_data IS NOT NULL
        AND tp.teeth_data != '{}'::jsonb
        ${toothNumberFilter ? sql`AND (t.value->>'toothNumber')::int = ${toothNumberFilter}` : sql``}
      ORDER BY tp.created_at DESC
    `);

    const toothHistory: ToothHistoryItem[] = rows.map((r) => ({
      toothNumber: r.tooth_number,
      status: r.status as 'healthy' | 'warning' | 'danger',
      comment: r.comment ?? null,
      procedureName: r.procedure_name,
      procedureId: r.procedure_id,
      treatmentPlanId: r.treatment_plan_id,
      treatmentPlanTitle: r.treatment_plan_title,
      scheduledAt: r.scheduled_at ?? null,
      completedAt: r.completed_at ?? null,
      createdAt: r.created_at,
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
        odId: dentist.userId,
        specialization: dentist.specialization,
        userName: user.name,
        userImage: user.image,
      })
      .from(appointment)
      .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
      .innerJoin(user, eq(dentist.userId, user.id))
      .where(eq(appointment.patientId, patientId));

    return dentists.map((d) => ({
      id: d.id,
      userId: d.odId,
      specialization: d.specialization,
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
      lastTreatmentTitle: null,
    };
  }
}
