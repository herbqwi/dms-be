import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';

import { PATIENT_LINK } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  allergy,
  dentist,
  member,
  patient,
  patientAllergy,
  toothTreatment,
  treatment,
  user,
  visit,
} from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import { buildSimpleConditions, compileFilteredQuery } from '../../../lib/filters';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkSubscriptionLimit, type SubscriptionCache } from '../../../lib/subscription-limits';
import { cancelFutureVisitsForPatient } from '../../../lib/visit-archival';
import {
  calculateAge,
  checkPatientAccess,
  dashboardStatusExpr,
  ensureOrganizationAccess,
  handlePatientDuplicateError,
  PATIENT_FILTER_REGISTRY,
  totalInvoicedExpr,
  totalPaidExpr,
} from './patients.helpers';
import type {
  CreatePatientInput,
  PatientDentist,
  PatientQueryFilters,
  PatientResponse,
  PatientSummary,
  ToothHistoryItem,
  ToothHistoryQuery,
  UpdatePatientInput,
} from './patients.schema';

const generateLinkCode = (): string => {
  const { CODE_LENGTH, CODE_CHARS } = PATIENT_LINK;
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
};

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
          linkCode: generateLinkCode(),
          linkToken: crypto.randomUUID(),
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

    const legacyConditions = buildSimpleConditions(PATIENT_FILTER_REGISTRY, {
      primaryDentistId: query.primaryDentistId,
      isActive: query.isActive,
      status: query.status,
    });

    const visitedByCondition = query.visitedByDentistId
      ? sql`${patient.id} IN (SELECT patient_id FROM visit WHERE dentist_id = ${query.visitedByDentistId} AND organization_id = ${organizationId})`
      : undefined;

    const baseConditions = [
      eq(patient.organizationId, organizationId),
      ...legacyConditions,
      ...(visitedByCondition ? [visitedByCondition] : []),
    ];

    const { where: whereClause, orderBy } = compileFilteredQuery(
      PATIENT_FILTER_REGISTRY,
      {
        search: query.search,
        filter: query.filter,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      baseConditions
    );

    const totalPaidSelect = totalPaidExpr.as('total_paid');
    const totalInvoicedSelect = totalInvoicedExpr.as('total_invoiced');
    const lastVisitTitleExpr = sql<string | null>`(
      SELECT ${visit.title} FROM ${visit}
      WHERE ${visit.patientId} = "patient"."id"
      ORDER BY ${visit.createdAt} DESC
      LIMIT 1
    )`.as('last_visit_title');
    const dashboardStatusSelect = dashboardStatusExpr.as('status');

    const baseQuery = this.db
      .select({
        patient: patient,
        totalPaid: totalPaidSelect,
        totalInvoiced: totalInvoicedSelect,
        lastVisitTitle: lastVisitTitleExpr,
        status: dashboardStatusSelect,
      })
      .from(patient)
      .where(whereClause);

    const orderedQuery =
      orderBy.length > 0
        ? baseQuery.orderBy(...orderBy)
        : baseQuery.orderBy(desc(patient.createdAt));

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
          const missingPatientsWhere = visitedByCondition
            ? and(
                eq(patient.organizationId, organizationId),
                inArray(patient.id, missingIds),
                visitedByCondition
              )
            : and(eq(patient.organizationId, organizationId), inArray(patient.id, missingIds));

          const missingPatientsRaw = await this.db
            .select({
              patient: patient,
              totalPaid: totalPaidExpr.as('total_paid'),
              totalInvoiced: totalInvoicedExpr.as('total_invoiced'),
              lastVisitTitle: sql<string | null>`(
                SELECT ${visit.title} FROM ${visit}
                WHERE ${visit.patientId} = "patient"."id"
                ORDER BY ${visit.createdAt} DESC
                LIMIT 1
              )`.as('last_visit_title'),
              status: dashboardStatusExpr.as('status'),
            })
            .from(patient)
            .where(missingPatientsWhere);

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

    const legacyConditions = buildSimpleConditions(PATIENT_FILTER_REGISTRY, {
      primaryDentistId: query.primaryDentistId,
      isActive: query.isActive,
      status: query.status,
    });

    const visitedByCondition = query.visitedByDentistId
      ? sql`${patient.id} IN (SELECT patient_id FROM visit WHERE dentist_id = ${query.visitedByDentistId} AND organization_id = ${organizationId})`
      : undefined;

    const baseConditions = [
      eq(patient.organizationId, organizationId),
      ...legacyConditions,
      ...(visitedByCondition ? [visitedByCondition] : []),
    ];

    const { where: whereClause, orderBy } = compileFilteredQuery(
      PATIENT_FILTER_REGISTRY,
      {
        search: query.search,
        filter: query.filter,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      baseConditions
    );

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
        .orderBy(...(orderBy.length > 0 ? orderBy : [desc(patient.createdAt)])),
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
        totalPaid: totalPaidExpr.as('total_paid'),
        totalInvoiced: totalInvoicedExpr.as('total_invoiced'),
        lastVisitTitle: sql<string | null>`(
          SELECT ${visit.title} FROM ${visit}
          WHERE ${visit.patientId} = "patient"."id"
          ORDER BY ${visit.createdAt} DESC
          LIMIT 1
        )`.as('last_visit_title'),
        status: dashboardStatusExpr.as('status'),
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
          totalPaid: totalPaidExpr.as('total_paid'),
          totalInvoiced: totalInvoicedExpr.as('total_invoiced'),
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
      await cancelFutureVisitsForPatient(tx, organizationId, patientId);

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
      .from(visit)
      .innerJoin(dentist, eq(visit.dentistId, dentist.id))
      .innerJoin(member, eq(dentist.memberId, member.id))
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(visit.patientId, patientId));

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

  async regenerateLink(
    activeOrganizationId: string | null,
    patientId: string
  ): Promise<{ linkCode: string; linkToken: string }> {
    await checkPatientAccess(this.db, patientId, activeOrganizationId);

    const newLinkCode = generateLinkCode();
    const newLinkToken = crypto.randomUUID();

    const [updated] = await this.db
      .update(patient)
      .set({ linkCode: newLinkCode, linkToken: newLinkToken })
      .where(eq(patient.id, patientId))
      .returning({ linkCode: patient.linkCode, linkToken: patient.linkToken });

    if (!updated) {
      throw new NotFoundException('Patient not found');
    }

    return { linkCode: updated.linkCode, linkToken: updated.linkToken };
  }

  async findByLinkCode(code: string) {
    const result = await this.db.query.patient.findFirst({
      where: eq(patient.linkCode, code.toUpperCase()),
      columns: {
        id: true,
        firstName: true,
        lastName: true,
        organizationId: true,
        userId: true,
      },
    });
    return result ?? null;
  }

  async findByLinkToken(token: string) {
    const result = await this.db.query.patient.findFirst({
      where: eq(patient.linkToken, token),
      columns: {
        id: true,
        firstName: true,
        lastName: true,
        organizationId: true,
        userId: true,
      },
    });
    return result ?? null;
  }

  private serializePatient(p: typeof patient.$inferSelect): PatientResponse {
    return {
      ...p,
      dateOfBirth: p.dateOfBirth || null,
      age: calculateAge(p.dateOfBirth),
      totalPaid: 0,
      totalUnpaid: 0,
      lastVisitTitle: null,
      allergies: [],
      hasDangerAllergy: false,
    };
  }
}
