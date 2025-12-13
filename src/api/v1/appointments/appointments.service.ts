import { and, between, count, eq, gt, lt, type SQL } from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, patient, user } from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { toUTC } from '../../../lib/timestamps';
import { checkAppointmentAccess, ensureOrganizationAccess } from './appointments.helpers';
import type {
  AppointmentResponse,
  AppointmentStatus,
  CreateAppointmentInput,
  UpdateAppointmentInput,
} from './appointments.schema';

interface AppointmentQuery {
  patientId?: string;
  dentistId?: string;
  branchId?: string;
  status?: AppointmentStatus;
  startDate?: Date;
  endDate?: Date;
  upcoming?: boolean;
  past?: boolean;
}

export class AppointmentsService {
  constructor(private db: Database) {}

  async createAppointment(
    activeOrganizationId: string | null,
    input: CreateAppointmentInput
  ): Promise<AppointmentResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const [newAppointment] = await this.db
      .insert(appointment)
      .values({
        patientId: input.patientId,
        dentistId: input.dentistId,
        branchId: input.branchId || null,
        treatmentPlanId: input.treatmentPlanId || null,
        startTime: input.startTime,
        endTime: input.endTime,
        status: input.status || 'scheduled',
        notes: input.notes || null,
        organizationId,
      })
      .returning();

    return this.getAppointment(activeOrganizationId, newAppointment!.id);
  }

  async getAppointments(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: AppointmentQuery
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
      conditions.push(between(appointment.startTime, query.startDate, query.endDate));
    } else if (query.startDate) {
      conditions.push(gt(appointment.startTime, query.startDate));
    } else if (query.endDate) {
      conditions.push(lt(appointment.startTime, query.endDate));
    }

    const now = new Date();
    if (query.upcoming) {
      conditions.push(gt(appointment.startTime, now));
    } else if (query.past) {
      conditions.push(lt(appointment.startTime, now));
    }

    const whereClause = and(...conditions);

    const appointmentsWithRelations = await this.db
      .select({
        appointment: appointment,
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
      .orderBy(appointment.startTime)
      .limit(limit)
      .offset(offset);

    const [totalResult] = await this.db
      .select({ count: count() })
      .from(appointment)
      .where(whereClause);

    const serializedAppointments = appointmentsWithRelations.map((row) =>
      this.serializeAppointment(row)
    );

    const total = totalResult?.count ?? 0;

    return createPaginatedResponse(serializedAppointments, total, page, limit);
  }

  async getAppointment(
    activeOrganizationId: string | null,
    appointmentId: string
  ): Promise<AppointmentResponse> {
    await checkAppointmentAccess(this.db, appointmentId, activeOrganizationId);

    const result = await this.db
      .select({
        appointment: appointment,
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
      .where(eq(appointment.id, appointmentId))
      .limit(1);

    return this.serializeAppointment(result[0]!);
  }

  async updateAppointment(
    activeOrganizationId: string | null,
    appointmentId: string,
    input: UpdateAppointmentInput
  ): Promise<AppointmentResponse> {
    await checkAppointmentAccess(this.db, appointmentId, activeOrganizationId);

    await this.db
      .update(appointment)
      .set({
        ...(input.dentistId !== undefined && { dentistId: input.dentistId }),
        ...(input.branchId !== undefined && { branchId: input.branchId || null }),
        ...(input.treatmentPlanId !== undefined && {
          treatmentPlanId: input.treatmentPlanId || null,
        }),
        ...(input.startTime !== undefined && { startTime: input.startTime }),
        ...(input.endTime !== undefined && { endTime: input.endTime }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.notes !== undefined && { notes: input.notes || null }),
        ...(input.cancellationReason !== undefined && {
          cancellationReason: input.cancellationReason || null,
        }),
      })
      .where(eq(appointment.id, appointmentId));

    return this.getAppointment(activeOrganizationId, appointmentId);
  }

  async deleteAppointment(
    activeOrganizationId: string | null,
    appointmentId: string
  ): Promise<void> {
    await checkAppointmentAccess(this.db, appointmentId, activeOrganizationId);
    await this.db.delete(appointment).where(eq(appointment.id, appointmentId));
  }

  private serializeAppointment(row: {
    appointment: typeof appointment.$inferSelect;
    patient: { id: string; firstName: string; lastName: string; photoUrl: string | null };
    dentist: { id: string; userId: string; specialization: string | null };
    user: { id: string; name: string; image: string | null };
  }): AppointmentResponse {
    const serialized = serializeModel(row.appointment);
    return {
      ...serialized,
      startTime: toUTC(row.appointment.startTime),
      endTime: toUTC(row.appointment.endTime),
      patient: row.patient,
      dentist: {
        ...row.dentist,
        user: row.user,
      },
    };
  }
}
