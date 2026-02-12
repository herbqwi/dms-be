import { and, between, count, desc, eq, gt, inArray, not, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  appointment,
  dentist,
  invoice,
  member,
  toothTreatment,
  treatment,
  visit,
} from '../../../db/schema';
import { user } from '../../../db/schema/auth.schema';
import { ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { generateInvoiceNumber } from '../invoices/invoices.helpers';
import type {
  AddToothTreatmentInput,
  CreateVisitInput,
  SyncVisitInvoicesInput,
  ToothHistoryItem,
  ToothTreatmentResponse,
  UpdateToothTreatmentInput,
  UpdateVisitInput,
  VisitQueryFilters,
  VisitResponse,
} from './visits.schema';

const FINISHED_STATUSES = ['completed', 'cancelled'] as const;

function buildVisitConditions(organizationId: string, filters: VisitQueryFilters) {
  const conditions = [eq(visit.organizationId, organizationId)];

  if (filters.patientId) {
    conditions.push(eq(visit.patientId, filters.patientId));
  }

  if (filters.dentistId) {
    conditions.push(eq(visit.dentistId, filters.dentistId));
  }

  if (filters.status) {
    conditions.push(
      eq(
        visit.status,
        filters.status as 'draft' | 'scheduled' | 'in_progress' | 'completed' | 'cancelled'
      )
    );
  }

  if (filters.date) {
    const dayStart = new Date(`${filters.date}T00:00:00.000Z`);
    const dayEnd = new Date(`${filters.date}T23:59:59.999Z`);
    conditions.push(between(visit.scheduledAt, dayStart, dayEnd));
  } else if (filters.start && filters.end) {
    conditions.push(between(visit.scheduledAt, new Date(filters.start), new Date(filters.end)));
  }

  if (filters.excludeFinished === 'true') {
    conditions.push(not(inArray(visit.status, [...FINISHED_STATUSES])));
  }

  if (filters.upcomingOnly === 'true') {
    conditions.push(gt(visit.scheduledAt, new Date()));
  }

  return conditions;
}

function buildSortColumn(sortBy?: string) {
  switch (sortBy) {
    case 'scheduledAt':
      return visit.scheduledAt;
    case 'status':
      return visit.status;
    default:
      return visit.createdAt;
  }
}

export class VisitsService {
  constructor(private db: Database) {}

  async createVisit(organizationId: string, input: CreateVisitInput): Promise<VisitResponse> {
    const created = await this.db.transaction(async (tx) => {
      const rows = await tx
        .insert(visit)
        .values({
          patientId: input.patientId,
          dentistId: input.dentistId,
          branchId: input.branchId,
          organizationId,
          title: input.title ?? null,
          notes: input.notes ?? null,
          status: 'draft',
          scheduledAt: input.scheduledAt ?? null,
        })
        .returning();

      const newVisit = rows[0];
      if (!newVisit) {
        throw new NotFoundException('Failed to create visit');
      }

      if (input.scheduledAt) {
        const startTime = new Date(input.scheduledAt);
        const endTime = new Date(startTime.getTime() + 30 * 60 * 1000);

        await tx.insert(appointment).values({
          patientId: input.patientId,
          dentistId: input.dentistId,
          branchId: input.branchId,
          visitId: newVisit.id,
          organizationId,
          title: input.title ?? null,
          startTime,
          endTime,
          status: 'scheduled',
        });
      }

      return newVisit;
    });

    return this.getVisitById(organizationId, created.id);
  }

  async getVisits(
    organizationId: string,
    filters: VisitQueryFilters
  ): Promise<PaginatedResponse<VisitResponse>> {
    const conditions = buildVisitConditions(organizationId, filters);
    const whereClause = and(...conditions);

    const sortCol = buildSortColumn(filters.sortBy);
    const orderDirection = filters.sortOrder === 'asc' ? sortCol : desc(sortCol);

    const isPaginated = filters.page !== undefined && filters.limit !== undefined;

    const [totalResult] = await this.db.select({ value: count() }).from(visit).where(whereClause);

    const total = totalResult?.value ?? 0;
    const page = filters.page ?? 1;
    const limit = isPaginated ? (filters.limit ?? 50) : total || 1;

    const baseQuery = this.db
      .select({
        id: visit.id,
        patientId: visit.patientId,
        dentistId: visit.dentistId,
        branchId: visit.branchId,
        organizationId: visit.organizationId,
        title: visit.title,
        notes: visit.notes,
        status: visit.status,
        scheduledAt: visit.scheduledAt,
        completedAt: visit.completedAt,
        createdAt: visit.createdAt,
        updatedAt: visit.updatedAt,
        dentistName: user.name,
      })
      .from(visit)
      .leftJoin(dentist, eq(visit.dentistId, dentist.id))
      .leftJoin(member, eq(dentist.memberId, member.id))
      .leftJoin(user, eq(member.userId, user.id))
      .where(whereClause)
      .orderBy(orderDirection);

    const visits = isPaginated
      ? await baseQuery.limit(limit).offset(calculateOffset(page, limit))
      : await baseQuery;

    const visitIds = visits.map((v) => v.id);

    let allToothTreatments: (typeof toothTreatment.$inferSelect & {
      treatmentName: string;
      treatmentColor: string;
      treatmentCode: string | null;
      catalogPrice: string;
    })[] = [];

    if (visitIds.length > 0) {
      const ttRows = await this.db
        .select({
          id: toothTreatment.id,
          visitId: toothTreatment.visitId,
          toothNumber: toothTreatment.toothNumber,
          treatmentId: toothTreatment.treatmentId,
          priceOverride: toothTreatment.priceOverride,
          organizationId: toothTreatment.organizationId,
          createdAt: toothTreatment.createdAt,
          updatedAt: toothTreatment.updatedAt,
          treatmentName: treatment.name,
          treatmentColor: treatment.color,
          treatmentCode: treatment.code,
          catalogPrice: treatment.price,
        })
        .from(toothTreatment)
        .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
        .where(
          sql`${toothTreatment.visitId} IN (${sql.join(
            visitIds.map((id) => sql`${id}`),
            sql`, `
          )})`
        );

      allToothTreatments = ttRows;
    }

    const treatmentsByVisit = new Map<string, typeof allToothTreatments>();
    for (const tt of allToothTreatments) {
      const existing = treatmentsByVisit.get(tt.visitId) ?? [];
      existing.push(tt);
      treatmentsByVisit.set(tt.visitId, existing);
    }

    const data: VisitResponse[] = visits.map((v) => {
      const vTreatments = treatmentsByVisit.get(v.id) ?? [];
      const toothTreatmentsResponse: ToothTreatmentResponse[] = vTreatments.map((tt) => ({
        id: tt.id,
        visitId: tt.visitId,
        toothNumber: tt.toothNumber,
        treatmentId: tt.treatmentId,
        treatmentName: tt.treatmentName,
        treatmentColor: tt.treatmentColor,
        treatmentCode: tt.treatmentCode,
        catalogPrice: tt.catalogPrice,
        priceOverride: tt.priceOverride,
        effectivePrice: tt.priceOverride ?? tt.catalogPrice,
        createdAt: tt.createdAt,
        updatedAt: tt.updatedAt,
      }));
      const totalPrice = String(
        toothTreatmentsResponse.reduce((sum, t) => sum + parseFloat(t.effectivePrice), 0)
      );

      return {
        id: v.id,
        patientId: v.patientId,
        dentistId: v.dentistId,
        branchId: v.branchId,
        organizationId: v.organizationId,
        title: v.title,
        notes: v.notes,
        status: v.status,
        scheduledAt: v.scheduledAt,
        completedAt: v.completedAt,
        totalPrice,
        dentistName: v.dentistName,
        toothTreatments: toothTreatmentsResponse,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
      };
    });

    return createPaginatedResponse(data, total, page, limit);
  }

  async getVisitById(organizationId: string, visitId: string): Promise<VisitResponse> {
    const rows = await this.db
      .select({
        id: visit.id,
        patientId: visit.patientId,
        dentistId: visit.dentistId,
        branchId: visit.branchId,
        organizationId: visit.organizationId,
        title: visit.title,
        notes: visit.notes,
        status: visit.status,
        scheduledAt: visit.scheduledAt,
        completedAt: visit.completedAt,
        createdAt: visit.createdAt,
        updatedAt: visit.updatedAt,
        dentistName: user.name,
      })
      .from(visit)
      .leftJoin(dentist, eq(visit.dentistId, dentist.id))
      .leftJoin(member, eq(dentist.memberId, member.id))
      .leftJoin(user, eq(member.userId, user.id))
      .where(and(eq(visit.id, visitId), eq(visit.organizationId, organizationId)))
      .limit(1);

    const v = rows[0];
    if (!v) {
      throw new NotFoundException('Visit not found');
    }

    const ttRows = await this.db
      .select({
        id: toothTreatment.id,
        visitId: toothTreatment.visitId,
        toothNumber: toothTreatment.toothNumber,
        treatmentId: toothTreatment.treatmentId,
        priceOverride: toothTreatment.priceOverride,
        organizationId: toothTreatment.organizationId,
        createdAt: toothTreatment.createdAt,
        updatedAt: toothTreatment.updatedAt,
        treatmentName: treatment.name,
        treatmentColor: treatment.color,
        treatmentCode: treatment.code,
        catalogPrice: treatment.price,
      })
      .from(toothTreatment)
      .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
      .where(eq(toothTreatment.visitId, visitId));

    const toothTreatmentsResponse: ToothTreatmentResponse[] = ttRows.map((tt) => ({
      id: tt.id,
      visitId: tt.visitId,
      toothNumber: tt.toothNumber,
      treatmentId: tt.treatmentId,
      treatmentName: tt.treatmentName,
      treatmentColor: tt.treatmentColor,
      treatmentCode: tt.treatmentCode,
      catalogPrice: tt.catalogPrice,
      priceOverride: tt.priceOverride,
      effectivePrice: tt.priceOverride ?? tt.catalogPrice,
      createdAt: tt.createdAt,
      updatedAt: tt.updatedAt,
    }));

    const totalPrice = String(
      toothTreatmentsResponse.reduce((sum, t) => sum + parseFloat(t.effectivePrice), 0)
    );

    return {
      id: v.id,
      patientId: v.patientId,
      dentistId: v.dentistId,
      branchId: v.branchId,
      organizationId: v.organizationId,
      title: v.title,
      notes: v.notes,
      status: v.status,
      scheduledAt: v.scheduledAt,
      completedAt: v.completedAt,
      totalPrice,
      dentistName: v.dentistName,
      toothTreatments: toothTreatmentsResponse,
      createdAt: v.createdAt,
      updatedAt: v.updatedAt,
    };
  }

  async updateVisit(
    organizationId: string,
    visitId: string,
    input: UpdateVisitInput
  ): Promise<VisitResponse> {
    const existing = await this.db
      .select({ id: visit.id, scheduledAt: visit.scheduledAt })
      .from(visit)
      .where(and(eq(visit.id, visitId), eq(visit.organizationId, organizationId)))
      .limit(1);

    if (!existing[0]) {
      throw new NotFoundException('Visit not found');
    }

    const updateData: Record<string, unknown> = {};
    if (input.title !== undefined) updateData.title = input.title;
    if (input.notes !== undefined) updateData.notes = input.notes;
    if (input.scheduledAt !== undefined) updateData.scheduledAt = input.scheduledAt;
    if (input.dentistId !== undefined) updateData.dentistId = input.dentistId;
    if (input.status !== undefined) {
      updateData.status = input.status;
      if (input.status === 'completed') {
        updateData.completedAt = new Date();
      }
    }

    if (Object.keys(updateData).length > 0) {
      await this.db.update(visit).set(updateData).where(eq(visit.id, visitId));
    }

    const appointmentUpdate: Record<string, unknown> = {};
    if (input.dentistId !== undefined) appointmentUpdate.dentistId = input.dentistId;
    if (input.scheduledAt !== undefined) {
      const linkedAppointments = await this.db
        .select({
          id: appointment.id,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
        })
        .from(appointment)
        .where(
          and(eq(appointment.visitId, visitId), eq(appointment.organizationId, organizationId))
        )
        .limit(1);

      const linked = linkedAppointments[0];
      if (linked && input.scheduledAt) {
        const oldStart = linked.startTime.getTime();
        const oldEnd = linked.endTime.getTime();
        const duration = oldEnd - oldStart;
        const newStart = new Date(input.scheduledAt);
        appointmentUpdate.startTime = newStart;
        appointmentUpdate.endTime = new Date(newStart.getTime() + duration);
      } else if (linked && !input.scheduledAt) {
        appointmentUpdate.startTime = linked.startTime;
        appointmentUpdate.endTime = linked.endTime;
      }
    }

    if (input.status === 'cancelled') {
      appointmentUpdate.status = 'cancelled';
    } else if (input.status === 'completed') {
      appointmentUpdate.status = 'completed';
    }

    if (Object.keys(appointmentUpdate).length > 0) {
      await this.db
        .update(appointment)
        .set(appointmentUpdate)
        .where(
          and(eq(appointment.visitId, visitId), eq(appointment.organizationId, organizationId))
        );
    }

    return this.getVisitById(organizationId, visitId);
  }

  async deleteVisit(organizationId: string, visitId: string): Promise<void> {
    const existing = await this.db
      .select({ id: visit.id })
      .from(visit)
      .where(and(eq(visit.id, visitId), eq(visit.organizationId, organizationId)))
      .limit(1);

    if (!existing[0]) {
      throw new NotFoundException('Visit not found');
    }

    await this.db.transaction(async (tx) => {
      await tx
        .delete(appointment)
        .where(
          and(eq(appointment.visitId, visitId), eq(appointment.organizationId, organizationId))
        );

      await tx.delete(visit).where(eq(visit.id, visitId));
    });
  }

  async addToothTreatment(
    organizationId: string,
    visitId: string,
    input: AddToothTreatmentInput
  ): Promise<ToothTreatmentResponse> {
    const existingVisit = await this.db
      .select({ id: visit.id })
      .from(visit)
      .where(and(eq(visit.id, visitId), eq(visit.organizationId, organizationId)))
      .limit(1);

    if (!existingVisit[0]) {
      throw new NotFoundException('Visit not found');
    }

    const treatmentRow = await this.db
      .select({
        id: treatment.id,
        name: treatment.name,
        color: treatment.color,
        code: treatment.code,
        price: treatment.price,
      })
      .from(treatment)
      .where(and(eq(treatment.id, input.treatmentId), eq(treatment.organizationId, organizationId)))
      .limit(1);

    const t = treatmentRow[0];
    if (!t) {
      throw new NotFoundException('Treatment not found');
    }

    const rows = await this.db
      .insert(toothTreatment)
      .values({
        visitId,
        toothNumber: input.toothNumber,
        treatmentId: input.treatmentId,
        priceOverride: input.priceOverride ?? null,
        organizationId,
      })
      .returning();

    const created = rows[0];
    if (!created) {
      throw new NotFoundException('Failed to create tooth treatment');
    }

    return {
      id: created.id,
      visitId: created.visitId,
      toothNumber: created.toothNumber,
      treatmentId: created.treatmentId,
      treatmentName: t.name,
      treatmentColor: t.color,
      treatmentCode: t.code,
      catalogPrice: t.price,
      priceOverride: created.priceOverride,
      effectivePrice: created.priceOverride ?? t.price,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  }

  async updateToothTreatment(
    organizationId: string,
    visitId: string,
    toothTreatmentId: string,
    input: UpdateToothTreatmentInput
  ): Promise<ToothTreatmentResponse> {
    const existing = await this.db
      .select({
        id: toothTreatment.id,
        visitId: toothTreatment.visitId,
      })
      .from(toothTreatment)
      .where(
        and(
          eq(toothTreatment.id, toothTreatmentId),
          eq(toothTreatment.visitId, visitId),
          eq(toothTreatment.organizationId, organizationId)
        )
      )
      .limit(1);

    if (!existing[0]) {
      throw new NotFoundException('Tooth treatment not found');
    }

    await this.db
      .update(toothTreatment)
      .set({ priceOverride: input.priceOverride ?? null })
      .where(eq(toothTreatment.id, toothTreatmentId));

    const rows = await this.db
      .select({
        id: toothTreatment.id,
        visitId: toothTreatment.visitId,
        toothNumber: toothTreatment.toothNumber,
        treatmentId: toothTreatment.treatmentId,
        priceOverride: toothTreatment.priceOverride,
        createdAt: toothTreatment.createdAt,
        updatedAt: toothTreatment.updatedAt,
        treatmentName: treatment.name,
        treatmentColor: treatment.color,
        treatmentCode: treatment.code,
        catalogPrice: treatment.price,
      })
      .from(toothTreatment)
      .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
      .where(eq(toothTreatment.id, toothTreatmentId))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new NotFoundException('Tooth treatment not found');
    }

    return {
      id: row.id,
      visitId: row.visitId,
      toothNumber: row.toothNumber,
      treatmentId: row.treatmentId,
      treatmentName: row.treatmentName,
      treatmentColor: row.treatmentColor,
      treatmentCode: row.treatmentCode,
      catalogPrice: row.catalogPrice,
      priceOverride: row.priceOverride,
      effectivePrice: row.priceOverride ?? row.catalogPrice,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async removeToothTreatment(
    organizationId: string,
    visitId: string,
    toothTreatmentId: string
  ): Promise<void> {
    const existing = await this.db
      .select({ id: toothTreatment.id })
      .from(toothTreatment)
      .where(
        and(
          eq(toothTreatment.id, toothTreatmentId),
          eq(toothTreatment.visitId, visitId),
          eq(toothTreatment.organizationId, organizationId)
        )
      )
      .limit(1);

    if (!existing[0]) {
      throw new NotFoundException('Tooth treatment not found');
    }

    await this.db.delete(toothTreatment).where(eq(toothTreatment.id, toothTreatmentId));
  }

  async syncVisitInvoices(
    organizationId: string,
    input: SyncVisitInvoicesInput
  ): Promise<PaginatedResponse<VisitResponse>> {
    const visitsResult = await this.getVisits(organizationId, { patientId: input.patientId });
    const allVisits = visitsResult.data;

    await this.db.transaction(async (tx) => {
      for (const v of allVisits) {
        if (v.status === 'cancelled') continue;
        if (v.toothTreatments.length === 0) continue;

        const totalAmount = String(
          v.toothTreatments.reduce((sum, t) => sum + parseFloat(t.effectivePrice), 0)
        );

        const existingInvoice = await tx
          .select({ id: invoice.id })
          .from(invoice)
          .where(and(eq(invoice.visitId, v.id), eq(invoice.organizationId, organizationId)))
          .limit(1);

        if (existingInvoice[0]) {
          await tx
            .update(invoice)
            .set({
              totalAmount,
              title: v.title ? `فاتورة - ${v.title}` : `فاتورة علاج`,
            })
            .where(eq(invoice.id, existingInvoice[0].id));
        } else {
          const invoiceNumber = generateInvoiceNumber(organizationId);
          const dueDate = new Date();
          dueDate.setDate(dueDate.getDate() + 30);

          await tx.insert(invoice).values({
            invoiceNumber,
            patientId: input.patientId,
            visitId: v.id,
            organizationId,
            title: v.title ? `فاتورة - ${v.title}` : `فاتورة علاج`,
            totalAmount,
            status: 'pending',
            dueDate,
          });
        }
      }
    });

    return this.getVisits(organizationId, { patientId: input.patientId });
  }

  async getToothHistory(
    activeOrganizationId: string | null,
    patientId: string
  ): Promise<{ data: ToothHistoryItem[] }> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const rows = await this.db
      .select({
        id: toothTreatment.id,
        toothNumber: toothTreatment.toothNumber,
        treatmentId: toothTreatment.treatmentId,
        treatmentName: treatment.name,
        treatmentColor: treatment.color,
        treatmentCode: treatment.code,
        catalogPrice: treatment.price,
        priceOverride: toothTreatment.priceOverride,
        visitId: visit.id,
        visitTitle: visit.title,
        visitStatus: visit.status,
        visitScheduledAt: visit.scheduledAt,
        visitCreatedAt: visit.createdAt,
        dentistName: user.name,
      })
      .from(toothTreatment)
      .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
      .innerJoin(visit, eq(toothTreatment.visitId, visit.id))
      .leftJoin(dentist, eq(visit.dentistId, dentist.id))
      .leftJoin(member, eq(dentist.memberId, member.id))
      .leftJoin(user, eq(member.userId, user.id))
      .where(and(eq(visit.patientId, patientId), eq(visit.organizationId, organizationId)))
      .orderBy(desc(visit.createdAt));

    const data: ToothHistoryItem[] = rows.map((row) => ({
      id: row.id,
      toothNumber: row.toothNumber,
      treatmentId: row.treatmentId,
      treatmentName: row.treatmentName,
      treatmentColor: row.treatmentColor,
      treatmentCode: row.treatmentCode,
      effectivePrice: row.priceOverride ?? row.catalogPrice,
      visitId: row.visitId,
      visitTitle: row.visitTitle,
      visitStatus: row.visitStatus,
      visitDate: row.visitScheduledAt ?? row.visitCreatedAt,
      dentistName: row.dentistName,
    }));

    return { data };
  }
}
