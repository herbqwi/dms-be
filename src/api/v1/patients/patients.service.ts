import { and, asc, count, desc, eq, inArray, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  appointment,
  dentist,
  invoice,
  patient,
  treatment,
  treatmentPlan,
  treatmentProcedure,
  user,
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

    const lastTreatmentStatusExpr = sql<
      'pending' | 'in_progress' | 'completed' | 'cancelled' | null
    >`(
      SELECT ${treatmentPlan.status} FROM ${treatmentPlan}
      WHERE ${treatmentPlan.patientId} = ${patient.id}
      ORDER BY ${treatmentPlan.createdAt} DESC
      LIMIT 1
    )`;
    const dashboardStatusExpr = sql<PatientStatus>`(
      CASE
        WHEN ${patient.isActive} = false THEN 'inactive'
        WHEN ${lastTreatmentStatusExpr} = 'completed' THEN 'completed'
        WHEN ${lastTreatmentStatusExpr} = 'pending' THEN 'followUp'
        WHEN ${lastTreatmentStatusExpr} = 'in_progress' THEN 'active'
        ELSE 'inactive'
      END
    )`;
    const lastVisitAtExpr = sql<Date | null>`(
      SELECT ${appointment.startTime} FROM ${appointment}
      WHERE ${appointment.patientId} = ${patient.id}
        AND ${appointment.status} = 'completed'
        AND ${appointment.startTime} < NOW()
      ORDER BY ${appointment.startTime} DESC
      LIMIT 1
    )`;

    if (query.status) {
      conditions.push(sql`${dashboardStatusExpr} = ${query.status}`);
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
      status: dashboardStatusExpr,
      lastVisitAt: lastVisitAtExpr,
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
    const dashboardStatusSelect = dashboardStatusExpr.as('status');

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

    const lastTreatmentStatusExpr = sql<
      'pending' | 'in_progress' | 'completed' | 'cancelled' | null
    >`(
      SELECT ${treatmentPlan.status} FROM ${treatmentPlan}
      WHERE ${treatmentPlan.patientId} = ${patient.id}
      ORDER BY ${treatmentPlan.createdAt} DESC
      LIMIT 1
    )`;
    const dashboardStatusExpr = sql<PatientStatus>`(
      CASE
        WHEN ${patient.isActive} = false THEN 'inactive'
        WHEN ${lastTreatmentStatusExpr} = 'completed' THEN 'completed'
        WHEN ${lastTreatmentStatusExpr} = 'pending' THEN 'followUp'
        WHEN ${lastTreatmentStatusExpr} = 'in_progress' THEN 'active'
        ELSE 'inactive'
      END
    )`;
    const lastVisitAtExpr = sql<Date | null>`(
      SELECT ${appointment.startTime} FROM ${appointment}
      WHERE ${appointment.patientId} = ${patient.id}
        AND ${appointment.status} = 'completed'
        AND ${appointment.startTime} < NOW()
      ORDER BY ${appointment.startTime} DESC
      LIMIT 1
    )`;

    if (query.status) {
      conditions.push(sql`${dashboardStatusExpr} = ${query.status}`);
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
      status: dashboardStatusExpr,
      lastVisitAt: lastVisitAtExpr,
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

    const lastTreatmentStatusExpr = sql<
      'pending' | 'in_progress' | 'completed' | 'cancelled' | null
    >`(
      SELECT ${treatmentPlan.status} FROM ${treatmentPlan}
      WHERE ${treatmentPlan.patientId} = ${patient.id}
      ORDER BY ${treatmentPlan.createdAt} DESC
      LIMIT 1
    )`;
    const dashboardStatusExpr = sql<PatientStatus>`(
      CASE
        WHEN ${patient.isActive} = false THEN 'inactive'
        WHEN ${lastTreatmentStatusExpr} = 'completed' THEN 'completed'
        WHEN ${lastTreatmentStatusExpr} = 'pending' THEN 'followUp'
        WHEN ${lastTreatmentStatusExpr} = 'in_progress' THEN 'active'
        ELSE 'inactive'
      END
    )`;
    const dashboardStatusSelect = dashboardStatusExpr.as('status');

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
        status: dashboardStatusSelect,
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

      const [[financialData], [treatmentData]] = await Promise.all([
        this.db
          .select({
            totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as(
              'total_paid'
            ),
            totalInvoiced: sql<number>`COALESCE(${sum(invoice.totalAmount)}, 0)::integer`.as(
              'total_invoiced'
            ),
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
        totalUnpaid:
          Number(financialData?.totalInvoiced ?? 0) - Number(financialData?.totalPaid ?? 0),
        lastTreatmentTitle: treatmentData?.title ?? null,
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
          totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
          totalInvoiced: sql<number>`COALESCE(${sum(invoice.totalAmount)}, 0)::integer`.as(
            'total_invoiced'
          ),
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
  }

  async getToothHistory(
    activeOrganizationId: string | null,
    patientId: string,
    query: ToothHistoryQuery
  ): Promise<{ data: ToothHistoryItem[] }> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkPatientAccess(this.db, patientId, organizationId);

    const procedures = await this.db
      .select({
        procedureId: treatmentProcedure.id,
        procedureName: treatmentProcedure.name,
        teethData: treatmentProcedure.teethData,
        scheduledAt: treatmentProcedure.scheduledAt,
        status: treatmentProcedure.status,
        createdAt: treatmentProcedure.createdAt,
        treatmentPlanId: treatmentPlan.id,
        treatmentPlanTitle: treatmentPlan.title,
      })
      .from(treatmentProcedure)
      .innerJoin(treatmentPlan, eq(treatmentProcedure.treatmentPlanId, treatmentPlan.id))
      .where(
        and(
          eq(treatmentPlan.patientId, patientId),
          sql`${treatmentProcedure.teethData} IS NOT NULL AND ${treatmentProcedure.teethData} != '{}'::jsonb`
        )
      )
      .orderBy(desc(treatmentProcedure.createdAt));

    const toothHistory: ToothHistoryItem[] = [];

    const allTreatmentIds = new Set<string>();
    for (const proc of procedures) {
      const teethData = proc.teethData as
        | Record<
            string,
            {
              toothNumber: number;
              status: 'healthy' | 'warning' | 'danger';
              comment?: string | null;
              treatmentIds?: string[];
            }
          >
        | null;

      if (!teethData) {
        continue;
      }

      for (const toothInfo of Object.values(teethData)) {
        for (const treatmentId of toothInfo.treatmentIds ?? []) {
          if (treatmentId) {
            allTreatmentIds.add(treatmentId);
          }
        }
      }
    }

    const treatmentMetadataMap = new Map<
      string,
      { id: string; name: string; code: string | null; color: string; isActive: boolean }
    >();
    const treatmentIds = [...allTreatmentIds];
    if (treatmentIds.length > 0) {
      const treatmentRows = await this.db
        .select({
          id: treatment.id,
          name: treatment.name,
          code: treatment.code,
          color: treatment.color,
          isActive: treatment.isActive,
        })
        .from(treatment)
        .where(
          and(
            eq(treatment.organizationId, organizationId),
            inArray(treatment.id, treatmentIds)
          )
        );

      for (const row of treatmentRows) {
        treatmentMetadataMap.set(row.id, row);
      }
    }

    for (const proc of procedures) {
      if (!proc.teethData) continue;

      const teethData = proc.teethData as Record<
        string,
        {
          toothNumber: number;
          status: 'healthy' | 'warning' | 'danger';
          comment?: string | null;
          treatmentIds?: string[];
        }
      >;

      for (const [, toothInfo] of Object.entries(teethData)) {
        if (query.toothNumber && toothInfo.toothNumber !== query.toothNumber) {
          continue;
        }

        const treatments = (toothInfo.treatmentIds ?? [])
          .map((treatmentId) => treatmentMetadataMap.get(treatmentId))
          .filter(
            (
              treatmentInfo
            ): treatmentInfo is {
              id: string;
              name: string;
              code: string | null;
              color: string;
              isActive: boolean;
            } => Boolean(treatmentInfo)
          );

        toothHistory.push({
          toothNumber: toothInfo.toothNumber,
          status: toothInfo.status,
          comment: toothInfo.comment ?? null,
          treatments,
          procedureName: proc.procedureName,
          procedureId: proc.procedureId,
          treatmentPlanId: proc.treatmentPlanId,
          treatmentPlanTitle: proc.treatmentPlanTitle,
          scheduledAt: proc.scheduledAt?.toISOString() ?? null,
          completedAt: proc.status === 'completed' ? proc.createdAt.toISOString() : null,
          createdAt: proc.createdAt.toISOString(),
        });
      }
    }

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
