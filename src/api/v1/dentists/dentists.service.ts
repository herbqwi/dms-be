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
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from 'drizzle-orm';

import type { auth as authType } from '../../../auth';
import type { Database } from '../../../db';
import { appointment, dentist, member, patient, user, visit } from '../../../db/schema';
import { DENTIST } from '../../../config/constants';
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

function generateRandomDentistColor(): string {
  return DENTIST.COLORS[Math.floor(Math.random() * DENTIST.COLORS.length)];
}

export class DentistsService {
  constructor(private db: Database) {}

  private buildDentistWhereClause(
    organizationId: string,
    query: DentistQueryFilters
  ): ReturnType<typeof and> {
    const conditions = [eq(member.organizationId, organizationId), isNull(dentist.deletedAt)];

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

    const [existingActiveDentist] = await this.db
      .select({ id: dentist.id })
      .from(dentist)
      .where(and(eq(dentist.memberId, input.memberId), isNull(dentist.deletedAt)))
      .limit(1);

    if (existingActiveDentist) {
      return fetchDentistWithUser(this.db, existingActiveDentist.id);
    }

    await checkSubscriptionLimit(this.db, organizationId, 'dentists', cache);

    const createdOrRestoredDentist = await this.db.transaction(async (tx) => {
      const [archivedDentist] = await tx
        .select({ id: dentist.id })
        .from(dentist)
        .where(and(eq(dentist.memberId, input.memberId), isNotNull(dentist.deletedAt)))
        .orderBy(desc(dentist.deletedAt))
        .limit(1);

      if (archivedDentist) {
        const [restoredDentist] = await tx
          .update(dentist)
          .set({
            licenseNumber: input.licenseNumber || null,
            specialization: input.specialization || null,
            phone: input.phone || null,
            bio: input.bio || null,
            color: generateRandomDentistColor(),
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
          memberId: input.memberId,
          licenseNumber: input.licenseNumber || null,
          specialization: input.specialization || null,
          phone: input.phone || null,
          bio: input.bio || null,
          color: generateRandomDentistColor(),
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

    const dentistColumns = getTableColumns(dentist);

    const [dentistsResult, dentistCountResult] = await Promise.all([
      this.db
        .select({
          ...dentistColumns,
          userId: member.userId,
          organizationId: member.organizationId,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
          },
        })
        .from(dentist)
        .innerJoin(member, eq(dentist.memberId, member.id))
        .innerJoin(user, eq(member.userId, user.id))
        .where(whereClause)
        .orderBy(sortDir(orderByField))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(dentist)
        .innerJoin(member, eq(dentist.memberId, member.id))
        .innerJoin(user, eq(member.userId, user.id))
        .where(whereClause),
    ]);

    const dentists: DentistResponse[] = dentistsResult.map((d) => ({
      ...d,
    }));

    const total = dentistCountResult[0]?.count ?? 0;
    const result = createPaginatedResponse(dentists, total, page, limit);

    if (query.mustInclude) {
      const mustIncludeIds = query.mustInclude
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id.length > 0);

      if (mustIncludeIds.length > 0) {
        const existingIds = new Set(result.data.map((d) => d.id));
        const missingIds = mustIncludeIds.filter((id) => !existingIds.has(id));

        if (missingIds.length > 0) {
          const missingDentists = await this.db
            .select({
              ...dentistColumns,
              userId: member.userId,
              organizationId: member.organizationId,
              user: {
                id: user.id,
                name: user.name,
                email: user.email,
                image: user.image,
              },
            })
            .from(dentist)
            .innerJoin(member, eq(dentist.memberId, member.id))
            .innerJoin(user, eq(member.userId, user.id))
            .where(
              and(
                eq(member.organizationId, organizationId),
                inArray(dentist.id, missingIds)
              )
            );

          result.data.push(...missingDentists);
        }
      }
    }

    return result;
  }

  async getDentistsSummary(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: DentistQueryFilters
  ): Promise<PaginatedResponse<DentistSummary>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const baseCondition = and(
      eq(member.organizationId, organizationId),
      isNull(dentist.deletedAt)
    );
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
          memberId: dentist.memberId,
          userId: member.userId,
          specialization: dentist.specialization,
          color: dentist.color,
          user: {
            id: user.id,
            name: user.name,
            image: user.image,
          },
        })
        .from(dentist)
        .innerJoin(member, eq(dentist.memberId, member.id))
        .innerJoin(user, eq(member.userId, user.id))
        .where(searchCondition)
        .orderBy(desc(dentist.createdAt))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(dentist)
        .innerJoin(member, eq(dentist.memberId, member.id))
        .innerJoin(user, eq(member.userId, user.id))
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

    const slots = await this.db
      .select({
        appointmentId: appointment.id,
        patientId: patient.id,
        patientName: sql<string>`TRIM(CONCAT(${patient.firstName}, ' ', ${patient.lastName}))`.as(
          'patient_name'
        ),
        startTime: appointment.startTime,
        endTime: appointment.endTime,
        status: appointment.status,
        visitId: visit.id,
        visitTitle: visit.title,
      })
      .from(appointment)
      .innerJoin(patient, eq(appointment.patientId, patient.id))
      .leftJoin(visit, eq(appointment.visitId, visit.id))
      .where(
        and(
          eq(appointment.dentistId, dentistId),
          between(appointment.startTime, startDate, endDate)
        )
      )
      .orderBy(appointment.startTime);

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
      .where(
        and(
          eq(dentist.id, dentistId),
          sql`${dentist.memberId} IN (SELECT id FROM member WHERE organization_id = ${organizationId})`
        )
      )
      .returning({ id: dentist.id });

    if (!restoredDentist) {
      throw new NotFoundException('Dentist not found');
    }

    return fetchDentistWithUser(this.db, restoredDentist.id);
  }

  async getEligibleMembers(activeOrganizationId: string | null): Promise<EligibleMember[]> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const existingDentistMemberIds = this.db
      .select({ memberId: dentist.memberId })
      .from(dentist)
      .where(isNull(dentist.deletedAt));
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
          sql`${member.id} NOT IN (${existingDentistMemberIds})`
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
      const [activeDentist] = await this.db
        .select({ id: dentist.id })
        .from(dentist)
        .where(and(eq(dentist.memberId, memberId), isNull(dentist.deletedAt)))
        .limit(1);

      if (activeDentist) {
        return fetchDentistWithUser(this.db, activeDentist.id);
      }

      return this.createDentist(organizationId, { memberId }, cache);
    }

    return this.createDentist(organizationId, { memberId }, cache);
  }
}
