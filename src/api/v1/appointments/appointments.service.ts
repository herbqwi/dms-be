import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  ne,
  notInArray,
  type SQL,
  sql,
} from 'drizzle-orm';

import type { Database } from '../../../db';
import { appointment, dentist, invoice, member, patient, user } from '../../../db/schema';
import { BadRequestException, ConflictException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkSubscriptionLimit, type SubscriptionCache } from '../../../lib/subscription-limits';
import {
  checkAppointmentAccess,
  ensureOrganizationAccess,
  fetchAppointmentWithRelations,
  getAppointmentReadOnlyReasons,
} from './appointments.helpers';
import type {
  AppointmentQueryFilters,
  AppointmentResponse,
  CheckConflictInput,
  CreateAppointmentInput,
  UpdateAppointmentInput,
} from './appointments.schema';

function getStartOfNextDay(date: Date): Date {
  const nextDay = new Date(date);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  nextDay.setUTCHours(0, 0, 0, 0);
  return nextDay;
}

const NON_CONFLICTING_STATUSES = ['cancelled', 'completed', 'no_show'] as const;

export class AppointmentsService {
  constructor(private db: Database) {}

  private async assertAppointmentReferencesAreActive(
    organizationId: string,
    patientId: string,
    dentistId: string
  ): Promise<void> {
    const [patientRecord, dentistRecord] = await Promise.all([
      this.db.query.patient.findFirst({
        where: and(eq(patient.id, patientId), eq(patient.organizationId, organizationId)),
        columns: { id: true, isActive: true },
      }),
      this.db
        .select({ id: dentist.id, deletedAt: dentist.deletedAt })
        .from(dentist)
        .innerJoin(member, eq(dentist.memberId, member.id))
        .where(and(eq(dentist.id, dentistId), eq(member.organizationId, organizationId)))
        .limit(1)
        .then((rows) => rows[0] ?? undefined),
    ]);

    if (!patientRecord) {
      throw new BadRequestException('Patient not found in this organization', 'PATIENT_NOT_FOUND');
    }

    if (!dentistRecord) {
      throw new BadRequestException('Dentist not found in this organization', 'DENTIST_NOT_FOUND');
    }

    if (!patientRecord.isActive) {
      throw new BadRequestException(
        'Cannot modify appointment because patient is archived',
        'PATIENT_ARCHIVED'
      );
    }

    if (dentistRecord.deletedAt) {
      throw new BadRequestException(
        'Cannot modify appointment because dentist is archived',
        'DENTIST_ARCHIVED'
      );
    }
  }

  private async getAppointmentState(appointmentId: string): Promise<{
    patientId: string;
    startTime: Date;
    endTime: Date;
    dentistId: string;
    readOnlyReasons: ReturnType<typeof getAppointmentReadOnlyReasons>;
  }> {
    const [appointmentRecord] = await this.db
      .select({
        patientId: appointment.patientId,
        startTime: appointment.startTime,
        endTime: appointment.endTime,
        dentistId: appointment.dentistId,
        patientIsActive: patient.isActive,
        dentistDeletedAt: dentist.deletedAt,
      })
      .from(appointment)
      .innerJoin(patient, eq(appointment.patientId, patient.id))
      .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
      .where(eq(appointment.id, appointmentId))
      .limit(1);

    if (!appointmentRecord) {
      throw new BadRequestException('Appointment not found');
    }

    return {
      patientId: appointmentRecord.patientId,
      startTime: appointmentRecord.startTime,
      endTime: appointmentRecord.endTime,
      dentistId: appointmentRecord.dentistId,
      readOnlyReasons: getAppointmentReadOnlyReasons(
        appointmentRecord.dentistDeletedAt,
        appointmentRecord.patientIsActive
      ),
    };
  }

  private async checkTimeConflict(
    organizationId: string,
    dentistId: string,
    startTime: Date,
    endTime: Date,
    excludeAppointmentId?: string
  ): Promise<void> {
    const conditions: SQL[] = [
      eq(appointment.organizationId, organizationId),
      eq(appointment.dentistId, dentistId),
      lt(appointment.startTime, endTime),
      gt(appointment.endTime, startTime),
      notInArray(appointment.status, [...NON_CONFLICTING_STATUSES]),
    ];

    if (excludeAppointmentId) {
      conditions.push(ne(appointment.id, excludeAppointmentId));
    }

    const conflictingAppointments = await this.db
      .select({
        id: appointment.id,
        startTime: appointment.startTime,
        endTime: appointment.endTime,
      })
      .from(appointment)
      .where(and(...conditions))
      .limit(1);

    if (conflictingAppointments.length > 0) {
      throw new ConflictException(
        'This time slot conflicts with an existing appointment for this dentist',
        'TIME_SLOT_CONFLICT'
      );
    }
  }

  private async hasDentistConflict(
    organizationId: string,
    dentistId: string,
    startTime: Date,
    endTime: Date,
    excludeAppointmentId?: string
  ): Promise<boolean> {
    const conditions: SQL[] = [
      eq(appointment.organizationId, organizationId),
      eq(appointment.dentistId, dentistId),
      lt(appointment.startTime, endTime),
      gt(appointment.endTime, startTime),
      notInArray(appointment.status, [...NON_CONFLICTING_STATUSES]),
    ];

    if (excludeAppointmentId) {
      conditions.push(ne(appointment.id, excludeAppointmentId));
    }

    const conflictingAppointments = await this.db
      .select({ id: appointment.id })
      .from(appointment)
      .where(and(...conditions))
      .limit(1);

    return conflictingAppointments.length > 0;
  }

  private async hasPatientConflict(
    organizationId: string,
    patientId: string,
    startTime: Date,
    endTime: Date,
    excludeAppointmentId?: string
  ): Promise<boolean> {
    const conditions: SQL[] = [
      eq(appointment.organizationId, organizationId),
      eq(appointment.patientId, patientId),
      lt(appointment.startTime, endTime),
      gt(appointment.endTime, startTime),
      notInArray(appointment.status, [...NON_CONFLICTING_STATUSES]),
    ];

    if (excludeAppointmentId) {
      conditions.push(ne(appointment.id, excludeAppointmentId));
    }

    const conflictingAppointments = await this.db
      .select({ id: appointment.id })
      .from(appointment)
      .where(and(...conditions))
      .limit(1);

    return conflictingAppointments.length > 0;
  }

  async checkConflicts(
    activeOrganizationId: string | null,
    input: CheckConflictInput
  ): Promise<void> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const hasPatient = await this.hasPatientConflict(
      organizationId,
      input.patientId,
      input.startTime,
      input.endTime,
      input.excludeAppointmentId
    );

    if (hasPatient) {
      throw new ConflictException(
        'This patient already has an appointment at this time',
        'PATIENT_TIME_CONFLICT'
      );
    }

    if (input.dentistId) {
      const hasDentist = await this.hasDentistConflict(
        organizationId,
        input.dentistId,
        input.startTime,
        input.endTime,
        input.excludeAppointmentId
      );

      if (hasDentist) {
        throw new ConflictException(
          'This dentist already has an appointment at this time',
          'DENTIST_TIME_CONFLICT'
        );
      }
    }
  }

  async createAppointment(
    activeOrganizationId: string | null,
    input: CreateAppointmentInput,
    cache?: SubscriptionCache
  ): Promise<AppointmentResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkSubscriptionLimit(this.db, organizationId, 'appointments', cache);

    await this.assertAppointmentReferencesAreActive(
      organizationId,
      input.patientId,
      input.dentistId
    );

    await this.checkTimeConflict(organizationId, input.dentistId, input.startTime, input.endTime);

    const newAppointment = await this.db.transaction(async (tx) => {
      const [insertedAppointment] = await tx
        .insert(appointment)
        .values({
          patientId: input.patientId,
          dentistId: input.dentistId,
          branchId: input.branchId || null,
          visitId: input.visitId || null,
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

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const sortFieldMap = {
      createdAt: appointment.createdAt,
      startTime: appointment.startTime,
      endTime: appointment.endTime,
      status: appointment.status,
    } as const;

    const orderByField = sortFieldMap[sortBy];

    const latestInvoiceSq = this.db
      .select({
        visitId: invoice.visitId,
        invoiceId: invoice.id,
        invoiceStatus: invoice.status,
        rn: sql`ROW_NUMBER() OVER (PARTITION BY ${invoice.visitId} ORDER BY ${invoice.createdAt} DESC)`.as(
          'rn'
        ),
      })
      .from(invoice)
      .as('latest_invoice');

    const [results, totalResult] = await Promise.all([
      this.db
        .select({
          appointment,
          patient: {
            id: patient.id,
            firstName: patient.firstName,
            lastName: patient.lastName,
            photoUrl: patient.photoUrl,
            isActive: patient.isActive,
          },
          dentist: {
            id: dentist.id,
            userId: member.userId,
            specialization: dentist.specialization,
            deletedAt: dentist.deletedAt,
          },
          user: {
            id: user.id,
            name: user.name,
            image: user.image,
          },
          invoiceId: latestInvoiceSq.invoiceId,
          invoiceStatus: latestInvoiceSq.invoiceStatus,
        })
        .from(appointment)
        .innerJoin(patient, eq(appointment.patientId, patient.id))
        .innerJoin(dentist, eq(appointment.dentistId, dentist.id))
        .innerJoin(member, eq(dentist.memberId, member.id))
        .innerJoin(user, eq(member.userId, user.id))
        .leftJoin(
          latestInvoiceSq,
          and(
            eq(latestInvoiceSq.visitId, appointment.visitId),
            eq(latestInvoiceSq.rn, 1)
          )
        )
        .where(whereClause)
        .orderBy(sortDir(orderByField))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(appointment)
        .innerJoin(patient, eq(appointment.patientId, patient.id))
        .where(whereClause),
    ]);

    const total = totalResult[0]?.count ?? 0;

    const appointments = results.map((row) => {
      const readOnlyReasons = getAppointmentReadOnlyReasons(
        row.dentist.deletedAt,
        row.patient.isActive
      );

      return {
        ...row.appointment,
        patient: {
          id: row.patient.id,
          firstName: row.patient.firstName,
          lastName: row.patient.lastName,
          photoUrl: row.patient.photoUrl,
        },
        dentist: {
          id: row.dentist.id,
          userId: row.dentist.userId,
          specialization: row.dentist.specialization,
          user: row.user,
        },
        invoiceId: row.invoiceId ?? null,
        invoiceStatus: (row.invoiceStatus as AppointmentResponse['invoiceStatus']) ?? null,
        isReadOnly: readOnlyReasons.length > 0,
        readOnlyReasons,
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
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkAppointmentAccess(this.db, appointmentId, activeOrganizationId);

    const existingAppointment = await this.getAppointmentState(appointmentId);

    if (existingAppointment.readOnlyReasons.length > 0) {
      throw new BadRequestException(
        'Cannot update a read-only appointment',
        'APPOINTMENT_READ_ONLY',
        {
          reasons: existingAppointment.readOnlyReasons,
        }
      );
    }

    const newStartTime = input.startTime ?? existingAppointment.startTime;
    const newEndTime = input.endTime ?? existingAppointment.endTime;
    const newDentistId = input.dentistId ?? existingAppointment.dentistId;

    if (input.dentistId !== undefined) {
      await this.assertAppointmentReferencesAreActive(
        organizationId,
        existingAppointment.patientId,
        input.dentistId
      );
    }

    if (newEndTime <= newStartTime) {
      throw new BadRequestException('End time must be after start time');
    }

    const timeOrDentistChanged =
      input.startTime !== undefined || input.endTime !== undefined || input.dentistId !== undefined;

    if (timeOrDentistChanged) {
      await this.checkTimeConflict(
        organizationId,
        newDentistId,
        newStartTime,
        newEndTime,
        appointmentId
      );
    }

    const nullableFields: (keyof UpdateAppointmentInput)[] = [
      'branchId',
      'visitId',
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

    const existingAppointment = await this.getAppointmentState(appointmentId);
    if (existingAppointment.readOnlyReasons.length > 0) {
      throw new BadRequestException(
        'Cannot update a read-only appointment',
        'APPOINTMENT_READ_ONLY',
        {
          reasons: existingAppointment.readOnlyReasons,
        }
      );
    }

    await this.db
      .update(appointment)
      .set({ status: 'cancelled' })
      .where(eq(appointment.id, appointmentId));
  }
}
