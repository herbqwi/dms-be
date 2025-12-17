import { and, between, count, eq, ilike, or } from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, patient, treatmentPlan, user } from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { checkSubscriptionLimit } from '../../../lib/subscription-limits';
import { toUTC } from '../../../lib/timestamps';
import { checkDentistAccess, ensureOrganizationAccess } from './dentists.helpers';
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

  async createDentist(
    activeOrganizationId: string | null,
    input: CreateDentistInput
  ): Promise<DentistResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkSubscriptionLimit(this.db, organizationId, 'dentists');

    const [newDentist] = await this.db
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

    return this.getDentist(activeOrganizationId, newDentist!.id);
  }

  async getDentists(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: DentistQueryFilters
  ): Promise<PaginatedResponse<DentistResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const conditions = [eq(dentist.organizationId, organizationId)];

    if (query.specialization) {
      conditions.push(ilike(dentist.specialization, `%${query.specialization}%`));
    }

    const whereClause = and(...conditions);

    const dentistsWithUsers = await this.db
      .select({
        dentist: dentist,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        },
      })
      .from(dentist)
      .innerJoin(user, eq(dentist.userId, user.id))
      .where(
        query.search
          ? and(
              whereClause,
              or(ilike(user.name, `%${query.search}%`), ilike(user.email, `%${query.search}%`))
            )
          : whereClause
      )
      .limit(limit)
      .offset(offset);

    const [totalResult] = await this.db
      .select({ count: count() })
      .from(dentist)
      .innerJoin(user, eq(dentist.userId, user.id))
      .where(
        query.search
          ? and(
              whereClause,
              or(ilike(user.name, `%${query.search}%`), ilike(user.email, `%${query.search}%`))
            )
          : whereClause
      );

    const serializedDentists = dentistsWithUsers.map((row) => ({
      ...serializeModel(row.dentist),
      user: row.user,
    }));

    const total = totalResult?.count ?? 0;

    return createPaginatedResponse(serializedDentists, total, page, limit);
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

    const dentistsWithUsers = await this.db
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
      .limit(limit)
      .offset(offset);

    const [totalResult] = await this.db
      .select({ count: count() })
      .from(dentist)
      .innerJoin(user, eq(dentist.userId, user.id))
      .where(searchCondition);

    const total = totalResult?.count ?? 0;

    return createPaginatedResponse(dentistsWithUsers, total, page, limit);
  }

  async getDentist(
    activeOrganizationId: string | null,
    dentistId: string
  ): Promise<DentistResponse> {
    await checkDentistAccess(this.db, dentistId, activeOrganizationId);

    const result = await this.db
      .select({
        dentist: dentist,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        },
      })
      .from(dentist)
      .innerJoin(user, eq(dentist.userId, user.id))
      .where(eq(dentist.id, dentistId))
      .limit(1);

    const row = result[0]!;
    return {
      ...serializeModel(row.dentist),
      user: row.user,
    };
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
      startTime: toUTC(row.appointment.startTime),
      endTime: toUTC(row.appointment.endTime),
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

    await this.db
      .update(dentist)
      .set({
        ...(input.licenseNumber !== undefined && { licenseNumber: input.licenseNumber || null }),
        ...(input.specialization !== undefined && { specialization: input.specialization || null }),
        ...(input.phone !== undefined && { phone: input.phone || null }),
        ...(input.bio !== undefined && { bio: input.bio || null }),
      })
      .where(eq(dentist.id, dentistId));

    return this.getDentist(activeOrganizationId, dentistId);
  }

  async deleteDentist(activeOrganizationId: string | null, dentistId: string): Promise<void> {
    await checkDentistAccess(this.db, dentistId, activeOrganizationId);
    await this.db.delete(dentist).where(eq(dentist.id, dentistId));
  }
}
