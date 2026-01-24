import { and, count, desc, eq, gt, gte, inArray, lt, type SQL } from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, invoice, patient, user } from '../../../db/schema';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkSubscriptionLimit, type SubscriptionCache } from '../../../lib/subscription-limits';
import {
  checkAppointmentAccess,
  checkAppointmentConflicts,
  ensureOrganizationAccess,
  fetchAppointmentWithRelations,
} from './appointments.helpers';
import type {
  AppointmentQueryFilters,
  AppointmentResponse,
  CreateAppointmentInput,
  UpdateAppointmentInput,
} from './appointments.schema';

function getStartOfNextDay(date: Date): Date {
  const nextDay = new Date(date);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  nextDay.setUTCHours(0, 0, 0, 0);
  return nextDay;
}

export class AppointmentsService {
  constructor(private db: Database) {}

  async createAppointment(
    activeOrganizationId: string | null,
    input: CreateAppointmentInput,
    cache?: SubscriptionCache
  ): Promise<AppointmentResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkSubscriptionLimit(this.db, organizationId, 'appointments', cache);

    await checkAppointmentConflicts(this.db, organizationId, {
      dentistId: input.dentistId,
      patientId: input.patientId,
      startTime: input.startTime,
      endTime: input.endTime,
    });

    const newAppointment = await this.db.transaction(async (tx) => {
      const [insertedAppointment] = await tx
        .insert(appointment)
        .values({
          patientId: input.patientId,
          dentistId: input.dentistId,
          branchId: input.branchId || null,
          treatmentPlanId: input.treatmentPlanId || null,
          title: input.title || null,
          startTime: input.startTime,
          endTime: input.endTime,
          status: input.status || 'scheduled',
          notes: input.notes || null,
          organizationId,
        })
        .returning();

      if (!insertedAppointment) {
        throw new BadRequestException('Failed to create appointment');
      }

      return insertedAppointment;
    });

    return fetchAppointmentWithRelations(this.db, newAppointment.id);
  }

  async getAppointments(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: AppointmentQueryFilters
  ): Promise<PaginatedResponse<AppointmentResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const conditions: SQL[] = [eq(appointment.organizationId, organizationId)];

    if (query.patientId) {
      conditions.push(eq(appointment.patientId, query.patientId));
    }

    if (query.dentistId) {
      conditions.push(eq(appointment.dentistId, query.dentistId));
    }

    if (query.branchId) {
      conditions.push(eq(appointment.branchId, query.branchId));
    }

    if (query.status) {
      conditions.push(eq(appointment.status, query.status));
    }

    if (query.startDate && query.endDate) {
      conditions.push(gte(appointment.startTime, query.startDate));
      conditions.push(lt(appointment.startTime, getStartOfNextDay(query.endDate)));
    } else if (query.startDate) {
      conditions.push(gte(appointment.startTime, query.startDate));
    } else if (query.endDate) {
      conditions.push(lt(appointment.startTime, getStartOfNextDay(query.endDate)));
    }

    const now = new Date();
    if (query.upcoming) {
      conditions.push(gt(appointment.startTime, now));
    } else if (query.past) {
      conditions.push(lt(appointment.startTime, now));
    }

    if (query.excludeFinished) {
      conditions.push(inArray(appointment.status, ['scheduled', 'confirmed', 'in_progress']));
    }

    const whereClause = and(...conditions);

    const [results, totalResult] = await Promise.all([
      this.db
        .select({
          appointment,
          patient: {
            id: patient.id,
            firstName: patient.firstName,
            lastName: patient.lastName,
            photoUrl: patient.photoUrl,
          },
          dentist: {
            id: dentist.id,
            userId: dentist.userId,
            specialization: dentist.specialization,
          },
          user: {
            id: user.id,
            name: user.name,
            image: user.image,
          },
        })
        .from(appointment)
        .innerJoin(patient, eq(appointment.patientId, patient.id))
        .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
        .innerJoin(user, eq(dentist.userId, user.id))
        .where(whereClause)
        .orderBy(desc(appointment.startTime))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(appointment).where(whereClause),
    ]);

    const total = totalResult[0]?.count ?? 0;

    const treatmentPlanIds = results
      .map((row) => row.appointment.treatmentPlanId)
      .filter((id): id is string => id !== null);

    const invoiceMap = new Map<string, { id: string; status: string }>();

    if (treatmentPlanIds.length > 0) {
      const invoices = await this.db
        .select({
          id: invoice.id,
          treatmentPlanId: invoice.treatmentPlanId,
          status: invoice.status,
        })
        .from(invoice)
        .where(inArray(invoice.treatmentPlanId, treatmentPlanIds));

      for (const inv of invoices) {
        if (inv.treatmentPlanId) {
          invoiceMap.set(inv.treatmentPlanId, { id: inv.id, status: inv.status });
        }
      }
    }

    const appointments = results.map((row) => {
      const invoiceData = row.appointment.treatmentPlanId
        ? invoiceMap.get(row.appointment.treatmentPlanId)
        : null;

      return {
        ...row.appointment,
        patient: row.patient,
        dentist: {
          ...row.dentist,
          user: row.user,
        },
        invoiceId: invoiceData?.id ?? null,
        invoiceStatus: (invoiceData?.status as AppointmentResponse['invoiceStatus']) ?? null,
      };
    });

    return createPaginatedResponse(appointments, total, page, limit);
  }

  async getAppointment(
    activeOrganizationId: string | null,
    appointmentId: string
  ): Promise<AppointmentResponse> {
    await checkAppointmentAccess(this.db, appointmentId, activeOrganizationId);
    return fetchAppointmentWithRelations(this.db, appointmentId);
  }

  async updateAppointment(
    activeOrganizationId: string | null,
    appointmentId: string,
    input: UpdateAppointmentInput
  ): Promise<AppointmentResponse> {
    const appointmentEntity = await checkAppointmentAccess(
      this.db,
      appointmentId,
      activeOrganizationId
    );
    const organizationId = appointmentEntity.organizationId;

    const existingAppointment = await this.db.query.appointment.findFirst({
      where: (appt, { eq: eqOp }) => eqOp(appt.id, appointmentId),
      columns: { startTime: true, endTime: true, dentistId: true, patientId: true },
    });

    if (!existingAppointment) {
      throw new BadRequestException('Appointment not found');
    }

    const newStartTime = input.startTime ?? existingAppointment.startTime;
    const newEndTime = input.endTime ?? existingAppointment.endTime;
    const newDentistId = input.dentistId ?? existingAppointment.dentistId;

    if (newEndTime <= newStartTime) {
      throw new BadRequestException('End time must be after start time');
    }

    const hasTimeOrDentistChange =
      input.startTime !== undefined || input.endTime !== undefined || input.dentistId !== undefined;

    if (hasTimeOrDentistChange) {
      await checkAppointmentConflicts(this.db, organizationId, {
        dentistId: newDentistId,
        patientId: existingAppointment.patientId,
        startTime: newStartTime,
        endTime: newEndTime,
        excludeAppointmentId: appointmentId,
      });
    }

    const nullableFields: (keyof UpdateAppointmentInput)[] = [
      'branchId',
      'treatmentPlanId',
      'title',
      'notes',
      'cancellationReason',
    ];

    const updateFields = pickDefinedFields(input, nullableFields);

    if (input.dentistId !== undefined) {
      updateFields.dentistId = input.dentistId;
    }
    if (input.startTime !== undefined) {
      updateFields.startTime = input.startTime;
    }
    if (input.endTime !== undefined) {
      updateFields.endTime = input.endTime;
    }
    if (input.status !== undefined) {
      updateFields.status = input.status;
    }

    await this.db.update(appointment).set(updateFields).where(eq(appointment.id, appointmentId));

    return fetchAppointmentWithRelations(this.db, appointmentId);
  }

  async deleteAppointment(
    activeOrganizationId: string | null,
    appointmentId: string
  ): Promise<void> {
    await checkAppointmentAccess(this.db, appointmentId, activeOrganizationId);
    await this.db.delete(appointment).where(eq(appointment.id, appointmentId));
  }
}
