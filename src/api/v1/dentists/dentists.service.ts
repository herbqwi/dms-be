import { and, between, count, desc, eq, getTableColumns, ilike, or } from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, invitation, patient, treatmentPlan, user } from '../../../db/schema';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkSubscriptionLimit, type SubscriptionCache } from '../../../lib/subscription-limits';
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
  UpdateDentistInput,
} from './dentists.schema';

export class DentistsService {
  constructor(private db: Database) {}

  private buildDentistWhereClause(
    organizationId: string,
    query: DentistQueryFilters
  ): ReturnType<typeof and> {
    const conditions = [eq(dentist.organizationId, organizationId)];

    if (query.specialization) {
      conditions.push(ilike(dentist.specialization, `%${query.specialization}%`));
    }

    const baseWhereClause = and(...conditions);

    if (query.search) {
      return and(
        baseWhereClause,
        or(ilike(user.name, `%${query.search}%`), ilike(user.email, `%${query.search}%`))
      );
    }

    return baseWhereClause;
  }

  async createDentist(
    activeOrganizationId: string | null,
    input: CreateDentistInput,
    cache?: SubscriptionCache
  ): Promise<DentistResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkSubscriptionLimit(this.db, organizationId, 'dentists', cache);

    const newDentist = await this.db.transaction(async (tx) => {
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

    return fetchDentistWithUser(this.db, newDentist.id);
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

    const [dentistsResult, dentistCountResult, pendingInvitations] = await Promise.all([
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
        .orderBy(desc(dentist.createdAt)),
      this.db
        .select({ count: count() })
        .from(dentist)
        .innerJoin(user, eq(dentist.userId, user.id))
        .where(whereClause),
      this.db
        .select()
        .from(invitation)
        .where(
          and(
            eq(invitation.organizationId, organizationId),
            eq(invitation.status, 'pending'),
            eq(invitation.role, 'member')
          )
        )
        .orderBy(desc(invitation.createdAt)),
    ]);

    const activeDentists: DentistResponse[] = dentistsResult.map((d) => ({
      ...d,
      status: 'active' as const,
      invitationId: null,
      invitationEmail: null,
      invitationExpiresAt: null,
      invitationCreatedAt: null,
    }));

    const pendingDentists: DentistResponse[] = pendingInvitations
      .filter((inv) => {
        if (!query.search) return true;
        const searchLower = query.search.toLowerCase();
        return inv.email.toLowerCase().includes(searchLower);
      })
      .map((inv) => ({
        id: inv.id,
        userId: null,
        licenseNumber: null,
        specialization: null,
        phone: null,
        bio: null,
        organizationId: inv.organizationId,
        status: 'pending' as const,
        invitationId: inv.id,
        invitationEmail: inv.email,
        invitationExpiresAt: inv.expiresAt,
        invitationCreatedAt: inv.createdAt,
        user: null,
        createdAt: inv.createdAt,
        updatedAt: inv.createdAt,
      }));

    const allDentists = [...activeDentists, ...pendingDentists];
    const total = (dentistCountResult[0]?.count ?? 0) + pendingDentists.length;
    const paginatedData = allDentists.slice(offset, offset + limit);

    return createPaginatedResponse(paginatedData, total, page, limit);
  }

  async getDentistsSummary(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: DentistQueryFilters
  ): Promise<PaginatedResponse<DentistSummary>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const baseCondition = eq(dentist.organizationId, organizationId);
    const searchCondition = query.search
      ? and(baseCondition, ilike(user.name, `%${query.search}%`))
      : baseCondition;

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
    await checkDentistAccess(this.db, dentistId, activeOrganizationId);
    await this.db.delete(dentist).where(eq(dentist.id, dentistId));
  }
}
