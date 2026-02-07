import {
  and,
  asc,
  between,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  ilike,
  isNotNull,
  isNull,
  notInArray,
  or,
} from 'drizzle-orm';

import type { auth as authType } from '../../../config/auth';
import type { Database } from '../../../db';
import { appointment, dentist, member, patient, treatmentPlan, user } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkSubscriptionLimit, type SubscriptionCache } from '../../../lib/subscription-limits';
import { archiveDentistProfile } from './dentists.archive';
import {
  checkDentistAccess,
  ensureOrganizationAccess,
  fetchDentistWithUser,
} from './dentists.helpers';
import type {
  CreateDentistInput,
  DentistQueryFilters,
  DentistResponse,
  DentistScheduleResponse,
  DentistSummary,
  EligibleMember,
  UpdateDentistInput,
} from './dentists.schema';

export class DentistsService {
  constructor(private db: Database) {}

  private buildDentistWhereClause(
    organizationId: string,
    query: DentistQueryFilters
  ): ReturnType<typeof and> {
    const conditions = [eq(dentist.organizationId, organizationId), isNull(dentist.deletedAt)];

    if (query.specialization) {
      conditions.push(ilike(dentist.specialization, `%${query.specialization}%`));
    }

    if (query.hasCommission === 'true') {
      conditions.push(gt(dentist.commissionRate, 0));
    } else if (query.hasCommission === 'false') {
      conditions.push(eq(dentist.commissionRate, 0));
    }

    const baseWhereClause = and(...conditions);

    if (query.search) {
      const searchTerms = query.search
        .trim()
        .split(/\s+/)
        .filter((term) => term.length > 0);

      if (searchTerms.length > 0) {
        const searchConditions = searchTerms.map((term) =>
          or(ilike(user.name, `%${term}%`), ilike(user.email, `%${term}%`))
        );

        return and(baseWhereClause, ...searchConditions);
      }
    }

    return baseWhereClause;
  }

  async createDentist(
    activeOrganizationId: string | null,
    input: CreateDentistInput,
    cache?: SubscriptionCache
  ): Promise<DentistResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const existingActiveDentist = await this.db.query.dentist.findFirst({
      where: and(
        eq(dentist.userId, input.userId),
        eq(dentist.organizationId, organizationId),
        isNull(dentist.deletedAt)
      ),
      columns: { id: true },
    });

    if (existingActiveDentist) {
      return fetchDentistWithUser(this.db, existingActiveDentist.id);
    }

    await checkSubscriptionLimit(this.db, organizationId, 'dentists', cache);

    const createdOrRestoredDentist = await this.db.transaction(async (tx) => {
      const archivedDentist = await tx.query.dentist.findFirst({
        where: and(
          eq(dentist.userId, input.userId),
          eq(dentist.organizationId, organizationId),
          isNotNull(dentist.deletedAt)
        ),
        columns: { id: true },
        orderBy: (d, { desc: descOp }) => [descOp(d.deletedAt)],
      });

      if (archivedDentist) {
        const [restoredDentist] = await tx
          .update(dentist)
          .set({
            licenseNumber: input.licenseNumber || null,
            specialization: input.specialization || null,
            phone: input.phone || null,
            bio: input.bio || null,
            deletedAt: null,
          })
          .where(eq(dentist.id, archivedDentist.id))
          .returning();

        if (!restoredDentist) {
          throw new BadRequestException('Failed to restore dentist');
        }

        return restoredDentist;
      }

      const [insertedDentist] = await tx
        .insert(dentist)
        .values({
          userId: input.userId,
          licenseNumber: input.licenseNumber || null,
          specialization: input.specialization || null,
          phone: input.phone || null,
          bio: input.bio || null,
          organizationId,
        })
        .returning();

      if (!insertedDentist) {
        throw new BadRequestException('Failed to create dentist');
      }

      return insertedDentist;
    });

    return fetchDentistWithUser(this.db, createdOrRestoredDentist.id);
  }

  async getDentists(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: DentistQueryFilters
  ): Promise<PaginatedResponse<DentistResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const whereClause = this.buildDentistWhereClause(organizationId, query);

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const sortFieldMap = {
      createdAt: dentist.createdAt,
      name: user.name,
      phone: dentist.phone,
      commissionRate: dentist.commissionRate,
    } as const;

    const orderByField = sortFieldMap[sortBy];

    const [dentistsResult, dentistCountResult] = await Promise.all([
      this.db
        .select({
          ...getTableColumns(dentist),
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
          },
        })
        .from(dentist)
        .innerJoin(user, eq(dentist.userId, user.id))
        .where(whereClause)
        .orderBy(sortDir(orderByField))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(dentist)
        .innerJoin(user, eq(dentist.userId, user.id))
        .where(whereClause),
    ]);

    const dentists: DentistResponse[] = dentistsResult.map((d) => ({
      ...d,
    }));

    const total = dentistCountResult[0]?.count ?? 0;

    return createPaginatedResponse(dentists, total, page, limit);
  }

  async getDentistsSummary(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: DentistQueryFilters
  ): Promise<PaginatedResponse<DentistSummary>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const baseCondition = and(eq(dentist.organizationId, organizationId), isNull(dentist.deletedAt));
    const searchTerms = query.search
      ? query.search
          .trim()
          .split(/\s+/)
          .filter((term) => term.length > 0)
      : [];
    const searchConditions = searchTerms.map((term) =>
      or(ilike(user.name, `%${term}%`), ilike(user.email, `%${term}%`))
    );
    const searchCondition =
      searchConditions.length > 0 ? and(baseCondition, ...searchConditions) : baseCondition;

    const [dentistsWithUsers, totalResult] = await Promise.all([
      this.db
        .select({
          id: dentist.id,
          userId: dentist.userId,
          specialization: dentist.specialization,
          user: {
            id: user.id,
            name: user.name,
            image: user.image,
          },
        })
        .from(dentist)
        .innerJoin(user, eq(dentist.userId, user.id))
        .where(searchCondition)
        .orderBy(desc(dentist.createdAt))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(dentist)
        .innerJoin(user, eq(dentist.userId, user.id))
        .where(searchCondition),
    ]);

    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(dentistsWithUsers, total, page, limit);
  }

  async getDentist(
    activeOrganizationId: string | null,
    dentistId: string
  ): Promise<DentistResponse> {
    await checkDentistAccess(this.db, dentistId, activeOrganizationId);
    return fetchDentistWithUser(this.db, dentistId);
  }

  async getDentistSchedule(
    activeOrganizationId: string | null,
    dentistId: string,
    startDate: Date,
    endDate: Date
  ): Promise<DentistScheduleResponse> {
    await checkDentistAccess(this.db, dentistId, activeOrganizationId);

    const appointments = await this.db
      .select({
        appointment: appointment,
        patient: {
          id: patient.id,
          firstName: patient.firstName,
          lastName: patient.lastName,
        },
        treatmentPlan: {
          id: treatmentPlan.id,
          title: treatmentPlan.title,
        },
      })
      .from(appointment)
      .innerJoin(patient, eq(appointment.patientId, patient.id))
      .leftJoin(treatmentPlan, eq(appointment.treatmentPlanId, treatmentPlan.id))
      .where(
        and(
          eq(appointment.dentistId, dentistId),
          between(appointment.startTime, startDate, endDate)
        )
      )
      .orderBy(appointment.startTime);

    const slots = appointments.map((row) => ({
      appointmentId: row.appointment.id,
      patientId: row.patient.id,
      patientName: `${row.patient.firstName} ${row.patient.lastName}`,
      startTime: row.appointment.startTime,
      endTime: row.appointment.endTime,
      status: row.appointment.status,
      treatmentPlanId: row.treatmentPlan?.id || null,
      treatmentPlanTitle: row.treatmentPlan?.title || null,
    }));

    return {
      dentistId,
      slots,
    };
  }

  async updateDentist(
    activeOrganizationId: string | null,
    dentistId: string,
    input: UpdateDentistInput
  ): Promise<DentistResponse> {
    await checkDentistAccess(this.db, dentistId, activeOrganizationId);

    const nullableFields: (keyof UpdateDentistInput)[] = [
      'licenseNumber',
      'specialization',
      'phone',
      'bio',
    ];

    await this.db
      .update(dentist)
      .set(pickDefinedFields(input, nullableFields))
      .where(eq(dentist.id, dentistId));

    return fetchDentistWithUser(this.db, dentistId);
  }

  async deleteDentist(activeOrganizationId: string | null, dentistId: string): Promise<void> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkDentistAccess(this.db, dentistId, organizationId);

    await this.db.transaction(async (tx) => {
      await archiveDentistProfile(tx, organizationId, dentistId);
    });
  }

  async restoreDentist(
    activeOrganizationId: string | null,
    dentistId: string
  ): Promise<DentistResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const [restoredDentist] = await this.db
      .update(dentist)
      .set({ deletedAt: null })
      .where(and(eq(dentist.id, dentistId), eq(dentist.organizationId, organizationId)))
      .returning({ id: dentist.id });

    if (!restoredDentist) {
      throw new NotFoundException('Dentist not found');
    }

    return fetchDentistWithUser(this.db, restoredDentist.id);
  }

  async getEligibleMembers(activeOrganizationId: string | null): Promise<EligibleMember[]> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const existingDentistUserIds = this.db
      .select({ userId: dentist.userId })
      .from(dentist)
      .where(and(eq(dentist.organizationId, organizationId), isNull(dentist.deletedAt)));
    const membersResult = await this.db
      .select({
        memberId: member.id,
        userId: member.userId,
        role: member.role,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        },
      })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(
        and(
          eq(member.organizationId, organizationId),
          notInArray(member.userId, existingDentistUserIds)
        )
      );
    return membersResult;
  }

  async promoteMemberToDentist(
    activeOrganizationId: string | null,
    memberId: string,
    auth: typeof authType,
    cache?: SubscriptionCache
  ): Promise<DentistResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const memberRecord = await this.db.query.member.findFirst({
      where: and(eq(member.id, memberId), eq(member.organizationId, organizationId)),
    });
    if (!memberRecord) {
      throw new NotFoundException('Member not found');
    }
    if (memberRecord.role === 'member') {
      await auth.api.updateMemberRole({
        headers: new Headers(),
        body: { memberId, role: 'dentist', organizationId },
      });
      const activeDentist = await this.db.query.dentist.findFirst({
        where: and(
          eq(dentist.userId, memberRecord.userId),
          eq(dentist.organizationId, organizationId),
          isNull(dentist.deletedAt)
        ),
      });

      if (activeDentist) {
        return fetchDentistWithUser(this.db, activeDentist.id);
      }

      return this.createDentist(organizationId, { userId: memberRecord.userId }, cache);
    }

    return this.createDentist(organizationId, { userId: memberRecord.userId }, cache);
  }
}
