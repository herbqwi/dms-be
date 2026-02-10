import { and, desc, eq, gte, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  dentist,
  invoice,
  member,
  patient,
  toothTreatment,
  treatment,
  visit,
} from '../../../db/schema';
import { user } from '../../../db/schema/auth.schema';
import { ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';
import { generateInvoiceNumber } from '../invoices/invoices.helpers';
import { checkVisitAccess } from './visits.helpers';
import type {
  AddToothTreatmentInput,
  CreateVisitInput,
  SyncVisitInvoicesInput,
  ToothHistoryItem,
  ToothTreatmentResponse,
  UpdateToothTreatmentInput,
  UpdateVisitInput,
  VisitByDateQuery,
  VisitByDateRangeQuery,
  VisitResponse,
} from './visits.schema';

const DEFAULT_VISIT_DURATION_MINUTES = 15;

interface VisitWindow {
  start: Date;
  end: Date;
}

export class VisitsService {
  constructor(private db: Database) {}

  private buildPatientFullName(firstName?: string | null, lastName?: string | null): string | null {
    const normalizedFirstName = firstName?.trim();
    const normalizedLastName = lastName?.trim();
    const fullName = [normalizedFirstName, normalizedLastName].filter(Boolean).join(' ');
    return fullName.length > 0 ? fullName : null;
  }

  private resolveVisitTitle(
    title: string | null | undefined,
    patientFirstName?: string | null,
    patientLastName?: string | null
  ): string | null {
    const normalizedTitle = title?.trim();
    return normalizedTitle || this.buildPatientFullName(patientFirstName, patientLastName);
  }

  private getVisitDurationMinutes(startDate: Date, endDate: Date): number {
    const durationMinutes = Math.round((endDate.getTime() - startDate.getTime()) / 60000);
    return durationMinutes > 0 ? durationMinutes : DEFAULT_VISIT_DURATION_MINUTES;
  }

  private hasVisitOverlap(proposedStart: Date, proposedEnd: Date, windows: VisitWindow[]): boolean {
    return windows.some((window) => proposedStart < window.end && proposedEnd > window.start);
  }

  private resolveNearestVisitStart(
    proposedStart: Date,
    durationMinutes: number,
    windows: VisitWindow[]
  ): Date {
    const proposedEnd = new Date(proposedStart.getTime() + durationMinutes * 60000);
    if (!this.hasVisitOverlap(proposedStart, proposedEnd, windows)) {
      return proposedStart;
    }

    const candidates: Date[] = [];
    for (const window of windows) {
      candidates.push(new Date(window.end));
      candidates.push(new Date(window.start.getTime() - durationMinutes * 60000));
    }

    candidates.sort(
      (a, b) =>
        Math.abs(a.getTime() - proposedStart.getTime()) -
        Math.abs(b.getTime() - proposedStart.getTime())
    );

    for (const candidateStart of candidates) {
      const candidateEnd = new Date(candidateStart.getTime() + durationMinutes * 60000);
      if (!this.hasVisitOverlap(candidateStart, candidateEnd, windows)) {
        return candidateStart;
      }
    }

    return proposedStart;
  }

  async createVisit(organizationId: string, input: CreateVisitInput): Promise<VisitResponse> {
    const created = await this.db.transaction(async (tx) => {
      let scheduledAt = input.scheduledAt ?? null;
      let endTime = input.endTime ?? null;

      if (scheduledAt && !endTime) {
        endTime = new Date(scheduledAt.getTime() + DEFAULT_VISIT_DURATION_MINUTES * 60000);
      }

      if (scheduledAt && endTime) {
        const durationMinutes = this.getVisitDurationMinutes(scheduledAt, endTime);
        const rows = await tx
          .select({
            scheduledAt: visit.scheduledAt,
            endTime: visit.endTime,
          })
          .from(visit)
          .where(
            and(
              eq(visit.organizationId, organizationId),
              or(eq(visit.dentistId, input.dentistId), eq(visit.patientId, input.patientId)),
              isNotNull(visit.scheduledAt),
              isNotNull(visit.endTime)
            )
          );

        const existingWindows: VisitWindow[] = rows.flatMap((row) => {
          if (!row.scheduledAt || !row.endTime) return [];
          return [{ start: row.scheduledAt, end: row.endTime }];
        });

        const resolvedStart = this.resolveNearestVisitStart(
          scheduledAt,
          durationMinutes,
          existingWindows
        );
        scheduledAt = resolvedStart;
        endTime = new Date(resolvedStart.getTime() + durationMinutes * 60000);
      }

      const patientRows = await tx
        .select({
          firstName: patient.firstName,
          lastName: patient.lastName,
        })
        .from(patient)
        .where(and(eq(patient.id, input.patientId), eq(patient.organizationId, organizationId)))
        .limit(1);
      const patientRow = patientRows[0];
      if (!patientRow) {
        throw new NotFoundException('Patient not found');
      }

      const resolvedTitle = this.resolveVisitTitle(
        input.title,
        patientRow.firstName,
        patientRow.lastName
      );

      const rows = await tx
        .insert(visit)
        .values({
          patientId: input.patientId,
          dentistId: input.dentistId,
          branchId: input.branchId,
          organizationId,
          title: resolvedTitle,
          notes: input.notes ?? null,
          status: 'draft',
          scheduledAt,
          endTime,
        })
        .returning();

      const newVisit = rows[0];
      if (!newVisit) {
        throw new NotFoundException('Failed to create visit');
      }

      return newVisit;
    });

    return this.getVisitById(organizationId, created.id);
  }

  async getVisits(
    organizationId: string,
    patientId: string,
    status?: string
  ): Promise<{ data: VisitResponse[] }> {
    const conditions = [eq(visit.organizationId, organizationId), eq(visit.patientId, patientId)];

    if (status) {
      conditions.push(eq(visit.status, status as (typeof visit.status.enumValues)[number]));
    }

    const visits = await this.db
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
        endTime: visit.endTime,
        completedAt: visit.completedAt,
        createdAt: visit.createdAt,
        updatedAt: visit.updatedAt,
        patientFirstName: patient.firstName,
        patientLastName: patient.lastName,
        dentistName: user.name,
      })
      .from(visit)
      .leftJoin(patient, eq(visit.patientId, patient.id))
      .leftJoin(dentist, eq(visit.dentistId, dentist.id))
      .leftJoin(member, eq(dentist.memberId, member.id))
      .leftJoin(user, eq(member.userId, user.id))
      .where(and(...conditions))
      .orderBy(desc(visit.createdAt));

    const visitIds = visits.map((v) => v.id);

    let allToothTreatments: (typeof toothTreatment.$inferSelect & {
      treatmentName: string;
      treatmentColor: string;
      treatmentCode: string | null;
      catalogPrice: number;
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
      const totalPrice = toothTreatmentsResponse.reduce((sum, t) => sum + t.effectivePrice, 0);

      return {
        id: v.id,
        patientId: v.patientId,
        dentistId: v.dentistId,
        branchId: v.branchId,
        organizationId: v.organizationId,
        title: this.resolveVisitTitle(v.title, v.patientFirstName, v.patientLastName),
        notes: v.notes,
        status: v.status,
        scheduledAt: v.scheduledAt,
        endTime: v.endTime,
        completedAt: v.completedAt,
        totalPrice,
        dentistName: v.dentistName,
        toothTreatments: toothTreatmentsResponse,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
      };
    });

    return { data };
  }

  async getVisitsByDateRange(
    organizationId: string,
    query: VisitByDateRangeQuery
  ): Promise<{ data: VisitResponse[] }> {
    const startDate = new Date(query.start);
    const endDate = new Date(query.end);

    const conditions = [
      eq(visit.organizationId, organizationId),
      gte(visit.scheduledAt, startDate),
      lte(visit.scheduledAt, endDate),
    ];

    if (query.dentistId) {
      conditions.push(eq(visit.dentistId, query.dentistId));
    }

    return this.getVisitsWithTreatments(conditions);
  }

  async getVisitsByDate(
    organizationId: string,
    query: VisitByDateQuery
  ): Promise<{ data: VisitResponse[] }> {
    const dayStart = new Date(`${query.date}T00:00:00.000Z`);
    const dayEnd = new Date(`${query.date}T23:59:59.999Z`);

    const conditions = [
      eq(visit.organizationId, organizationId),
      gte(visit.scheduledAt, dayStart),
      lte(visit.scheduledAt, dayEnd),
    ];

    if (query.dentistId) {
      conditions.push(eq(visit.dentistId, query.dentistId));
    }

    if (query.excludeFinished) {
      conditions.push(ne(visit.status, 'completed'));
      conditions.push(ne(visit.status, 'cancelled'));
      conditions.push(ne(visit.status, 'no_show'));
    }

    if (query.upcomingOnly) {
      const now = new Date();
      const upcomingCondition = or(
        gte(visit.endTime, now),
        and(isNull(visit.endTime), gte(visit.scheduledAt, now))
      );
      if (upcomingCondition) {
        conditions.push(upcomingCondition);
      }
    }

    return this.getVisitsWithTreatments(conditions);
  }

  private async getVisitsWithTreatments(
    conditions: ReturnType<typeof eq>[]
  ): Promise<{ data: VisitResponse[] }> {
    const visits = await this.db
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
        endTime: visit.endTime,
        completedAt: visit.completedAt,
        createdAt: visit.createdAt,
        updatedAt: visit.updatedAt,
        patientFirstName: patient.firstName,
        patientLastName: patient.lastName,
        dentistName: user.name,
      })
      .from(visit)
      .leftJoin(patient, eq(visit.patientId, patient.id))
      .leftJoin(dentist, eq(visit.dentistId, dentist.id))
      .leftJoin(member, eq(dentist.memberId, member.id))
      .leftJoin(user, eq(member.userId, user.id))
      .where(and(...conditions))
      .orderBy(desc(visit.scheduledAt));

    const visitIds = visits.map((v) => v.id);

    let allToothTreatments: (typeof toothTreatment.$inferSelect & {
      treatmentName: string;
      treatmentColor: string;
      treatmentCode: string | null;
      catalogPrice: number;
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
      const totalPrice = toothTreatmentsResponse.reduce((sum, t) => sum + t.effectivePrice, 0);

      return {
        id: v.id,
        patientId: v.patientId,
        dentistId: v.dentistId,
        branchId: v.branchId,
        organizationId: v.organizationId,
        title: this.resolveVisitTitle(v.title, v.patientFirstName, v.patientLastName),
        notes: v.notes,
        status: v.status,
        scheduledAt: v.scheduledAt,
        endTime: v.endTime,
        completedAt: v.completedAt,
        totalPrice,
        dentistName: v.dentistName,
        toothTreatments: toothTreatmentsResponse,
        createdAt: v.createdAt,
        updatedAt: v.updatedAt,
      };
    });

    return { data };
  }

  async getVisitById(organizationId: string, visitId: string): Promise<VisitResponse> {
    await checkVisitAccess(this.db, visitId, organizationId);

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
        endTime: visit.endTime,
        completedAt: visit.completedAt,
        createdAt: visit.createdAt,
        updatedAt: visit.updatedAt,
        patientFirstName: patient.firstName,
        patientLastName: patient.lastName,
        dentistName: user.name,
      })
      .from(visit)
      .leftJoin(patient, eq(visit.patientId, patient.id))
      .leftJoin(dentist, eq(visit.dentistId, dentist.id))
      .leftJoin(member, eq(dentist.memberId, member.id))
      .leftJoin(user, eq(member.userId, user.id))
      .where(eq(visit.id, visitId))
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

    const totalPrice = toothTreatmentsResponse.reduce((sum, t) => sum + t.effectivePrice, 0);

    return {
      id: v.id,
      patientId: v.patientId,
      dentistId: v.dentistId,
      branchId: v.branchId,
      organizationId: v.organizationId,
      title: this.resolveVisitTitle(v.title, v.patientFirstName, v.patientLastName),
      notes: v.notes,
      status: v.status,
      scheduledAt: v.scheduledAt,
      endTime: v.endTime,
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
    await checkVisitAccess(this.db, visitId, organizationId);

    const updateData: Record<string, unknown> = {};
    if (input.title !== undefined) updateData.title = input.title;
    if (input.notes !== undefined) updateData.notes = input.notes;
    if (input.scheduledAt !== undefined) updateData.scheduledAt = input.scheduledAt;
    if (input.endTime !== undefined) updateData.endTime = input.endTime;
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

    return this.getVisitById(organizationId, visitId);
  }

  async deleteVisit(organizationId: string, visitId: string): Promise<void> {
    await checkVisitAccess(this.db, visitId, organizationId);

    await this.db.delete(visit).where(eq(visit.id, visitId));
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
  ): Promise<{ data: VisitResponse[] }> {
    const visitsResult = await this.getVisits(organizationId, input.patientId);
    const visits = visitsResult.data;

    await this.db.transaction(async (tx) => {
      for (const v of visits) {
        if (v.status === 'cancelled') continue;
        if (v.toothTreatments.length === 0) continue;

        const totalAmount = v.toothTreatments.reduce((sum, t) => sum + t.effectivePrice, 0);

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

    return this.getVisits(organizationId, input.patientId);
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
        patientFirstName: patient.firstName,
        patientLastName: patient.lastName,
        dentistName: user.name,
      })
      .from(toothTreatment)
      .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
      .innerJoin(visit, eq(toothTreatment.visitId, visit.id))
      .leftJoin(patient, eq(visit.patientId, patient.id))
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
      visitTitle: this.resolveVisitTitle(row.visitTitle, row.patientFirstName, row.patientLastName),
      visitStatus: row.visitStatus,
      visitDate: row.visitScheduledAt ?? row.visitCreatedAt,
      dentistName: row.dentistName,
    }));

    return { data };
  }
}
