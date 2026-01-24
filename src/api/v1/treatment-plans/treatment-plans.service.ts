import { and, count, desc, eq, inArray, type SQL, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  dentist,
  invoice,
  patient,
  treatmentPlan,
  treatmentProcedure,
  user,
} from '../../../db/schema';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import {
  type TreatmentPlanStatus,
  validateTreatmentPlanStatusTransition,
} from '../../../lib/status-transitions';
import type { InvoiceStatus } from '../invoices/invoices.schema';
import {
  checkProcedureAccess,
  checkTreatmentPlanAccess,
  ensureOrganizationAccess,
  fetchTreatmentPlanWithRelations,
  recalculateAndUpdateEstimatedCost,
  syncLinkedInvoicesTotalAmount,
} from './treatment-plans.helpers';
import type {
  CreateProcedureInput,
  CreateTreatmentPlanInput,
  ProcedureResponse,
  TreatmentPlanQueryFilters,
  TreatmentPlanResponse,
  UpdateProcedureInput,
  UpdateTreatmentPlanInput,
} from './treatment-plans.schema';

export class TreatmentPlansService {
  constructor(private db: Database) {}

  async createTreatmentPlan(
    activeOrganizationId: string | null,
    input: CreateTreatmentPlanInput
  ): Promise<TreatmentPlanResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const proceduresTotalCost =
      input.procedures?.reduce((sum, proc) => sum + (proc.cost || 0), 0) ?? 0;
    const estimatedCost =
      input.procedures && input.procedures.length > 0
        ? proceduresTotalCost
        : input.estimatedCost || 0;

    const newPlan = await this.db.transaction(async (tx) => {
      const [plan] = await tx
        .insert(treatmentPlan)
        .values({
          patientId: input.patientId,
          dentistId: input.dentistId,
          title: input.title,
          description: input.description || null,
          toothNumber: input.toothNumber || null,
          status: input.status || 'pending',
          estimatedCost,
          notes: input.notes || null,
          organizationId,
        })
        .returning();

      if (!plan) {
        throw new BadRequestException('Failed to create treatment plan');
      }

      if (input.procedures && input.procedures.length > 0) {
        await tx.insert(treatmentProcedure).values(
          input.procedures.map((proc, index) => ({
            treatmentPlanId: plan.id,
            dentistId: proc.dentistId || null,
            name: proc.name,
            description: proc.description || null,
            toothNumber: proc.toothNumber || null,
            teethData: proc.teethData ?? null,
            status: proc.status || 'pending',
            stepOrder: proc.stepOrder || index + 1,
            cost: proc.cost || 0,
            notes: proc.notes || null,
            scheduledAt: proc.scheduledAt ?? null,
          }))
        );
      }

      return plan;
    });

    return fetchTreatmentPlanWithRelations(this.db, newPlan.id);
  }

  async getTreatmentPlans(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: TreatmentPlanQueryFilters
  ): Promise<PaginatedResponse<TreatmentPlanResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);
    const includeProcedures = query.include === 'procedures';

    const conditions: SQL[] = [eq(treatmentPlan.organizationId, organizationId)];

    if (query.patientId) {
      conditions.push(eq(treatmentPlan.patientId, query.patientId));
    }

    if (query.dentistId) {
      conditions.push(eq(treatmentPlan.dentistId, query.dentistId));
    }

    if (query.status) {
      conditions.push(eq(treatmentPlan.status, query.status));
    }

    const whereClause = and(...conditions);

    const [plansWithRelations, totalResult] = await Promise.all([
      this.db
        .select({
          treatmentPlan: treatmentPlan,
          patient: {
            id: patient.id,
            firstName: patient.firstName,
            lastName: patient.lastName,
          },
          dentist: {
            id: dentist.id,
          },
          user: {
            id: user.id,
            name: user.name,
          },
          totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
        })
        .from(treatmentPlan)
        .innerJoin(patient, eq(treatmentPlan.patientId, patient.id))
        .innerJoin(dentist, eq(treatmentPlan.dentistId, dentist.id))
        .innerJoin(user, eq(dentist.userId, user.id))
        .leftJoin(invoice, eq(invoice.treatmentPlanId, treatmentPlan.id))
        .where(whereClause)
        .groupBy(
          treatmentPlan.id,
          patient.id,
          patient.firstName,
          patient.lastName,
          dentist.id,
          user.id,
          user.name
        )
        .orderBy(desc(treatmentPlan.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(treatmentPlan).where(whereClause),
    ]);

    const planIds = plansWithRelations.map((row) => row.treatmentPlan.id);
    const proceduresMap: Map<string, ProcedureResponse[]> = new Map();
    const invoicesMap: Map<string, { id: string; invoiceNumber: string; status: InvoiceStatus }> =
      new Map();

    if (planIds.length > 0) {
      if (includeProcedures) {
        const allProcedures = await this.db.query.treatmentProcedure.findMany({
          where: (procs, { inArray: inArrayOp }) => inArrayOp(procs.treatmentPlanId, planIds),
          orderBy: (procs, { asc }) => [asc(procs.stepOrder)],
        });
        for (const proc of allProcedures) {
          const existing = proceduresMap.get(proc.treatmentPlanId) ?? [];
          existing.push(proc);
          proceduresMap.set(proc.treatmentPlanId, existing);
        }
      }

      const allInvoices = await this.db
        .select({
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          status: invoice.status,
          treatmentPlanId: invoice.treatmentPlanId,
          createdAt: invoice.createdAt,
        })
        .from(invoice)
        .where(inArray(invoice.treatmentPlanId, planIds))
        .orderBy(desc(invoice.createdAt));

      for (const inv of allInvoices) {
        if (inv.treatmentPlanId && !invoicesMap.has(inv.treatmentPlanId)) {
          invoicesMap.set(inv.treatmentPlanId, {
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            status: inv.status as InvoiceStatus,
          });
        }
      }
    }

    const serializedPlans = plansWithRelations.map((row) => ({
      ...row.treatmentPlan,
      totalPaid: Number(row.totalPaid),
      patient: row.patient,
      dentist: {
        id: row.dentist.id,
        user: row.user,
      },
      procedures: includeProcedures ? (proceduresMap.get(row.treatmentPlan.id) ?? []) : undefined,
      invoice: invoicesMap.get(row.treatmentPlan.id) ?? null,
    }));

    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(serializedPlans, total, page, limit);
  }

  async getTreatmentPlan(
    activeOrganizationId: string | null,
    treatmentPlanId: string
  ): Promise<TreatmentPlanResponse> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    return fetchTreatmentPlanWithRelations(this.db, treatmentPlanId);
  }

  async updateTreatmentPlan(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    input: UpdateTreatmentPlanInput
  ): Promise<TreatmentPlanResponse> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);

    if (input.status !== undefined) {
      const currentPlan = await this.db.query.treatmentPlan.findFirst({
        where: (tp, { eq: eqOp }) => eqOp(tp.id, treatmentPlanId),
        columns: { status: true },
      });
      if (currentPlan) {
        validateTreatmentPlanStatusTransition(
          currentPlan.status as TreatmentPlanStatus,
          input.status as TreatmentPlanStatus
        );
      }
    }

    const nullableFields: (keyof UpdateTreatmentPlanInput)[] = [
      'description',
      'toothNumber',
      'notes',
    ];

    const updateFields = pickDefinedFields(input, nullableFields);
    if (input.dentistId !== undefined) {
      updateFields.dentistId = input.dentistId;
    }
    if (input.title !== undefined) {
      updateFields.title = input.title;
    }
    if (input.status !== undefined) {
      updateFields.status = input.status;
    }

    await this.db
      .update(treatmentPlan)
      .set(updateFields)
      .where(eq(treatmentPlan.id, treatmentPlanId));

    return fetchTreatmentPlanWithRelations(this.db, treatmentPlanId);
  }

  async deleteTreatmentPlan(
    activeOrganizationId: string | null,
    treatmentPlanId: string
  ): Promise<void> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    await this.db.delete(treatmentPlan).where(eq(treatmentPlan.id, treatmentPlanId));
  }

  async addProcedure(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    input: CreateProcedureInput
  ): Promise<ProcedureResponse> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);

    return this.db.transaction(async (tx) => {
      const [maxOrderResult] = await tx
        .select({
          maxOrder: sql<number>`COALESCE(MAX(${treatmentProcedure.stepOrder}), 0)::integer`,
        })
        .from(treatmentProcedure)
        .where(eq(treatmentProcedure.treatmentPlanId, treatmentPlanId));

      const nextOrder = input.stepOrder || (maxOrderResult?.maxOrder ?? 0) + 1;

      const [newProcedure] = await tx
        .insert(treatmentProcedure)
        .values({
          treatmentPlanId,
          dentistId: input.dentistId || null,
          name: input.name,
          description: input.description || null,
          toothNumber: input.toothNumber || null,
          teethData: input.teethData ?? null,
          status: input.status || 'pending',
          stepOrder: nextOrder,
          cost: input.cost || 0,
          notes: input.notes || null,
          scheduledAt: input.scheduledAt ?? null,
        })
        .returning();

      if (!newProcedure) {
        throw new BadRequestException('Failed to create procedure');
      }

      const newEstimatedCost = await recalculateAndUpdateEstimatedCost(tx, treatmentPlanId);
      await syncLinkedInvoicesTotalAmount(tx, treatmentPlanId, newEstimatedCost);

      return newProcedure;
    });
  }

  async updateProcedure(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    procedureId: string,
    input: UpdateProcedureInput
  ): Promise<ProcedureResponse> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    await checkProcedureAccess(this.db, procedureId, treatmentPlanId);

    const nullableFields: (keyof UpdateProcedureInput)[] = [
      'description',
      'toothNumber',
      'notes',
      'dentistId',
      'teethData',
    ];

    if (input.cost !== undefined) {
      return this.db.transaction(async (tx) => {
        const [updatedProcedure] = await tx
          .update(treatmentProcedure)
          .set(pickDefinedFields(input, nullableFields))
          .where(eq(treatmentProcedure.id, procedureId))
          .returning();

        if (!updatedProcedure) {
          throw new BadRequestException('Failed to update procedure');
        }

        const newEstimatedCost = await recalculateAndUpdateEstimatedCost(tx, treatmentPlanId);
        await syncLinkedInvoicesTotalAmount(tx, treatmentPlanId, newEstimatedCost);

        return updatedProcedure;
      });
    }

    const [updatedProcedure] = await this.db
      .update(treatmentProcedure)
      .set(pickDefinedFields(input, nullableFields))
      .where(eq(treatmentProcedure.id, procedureId))
      .returning();

    if (!updatedProcedure) {
      throw new BadRequestException('Failed to update procedure');
    }

    return updatedProcedure;
  }

  async deleteProcedure(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    procedureId: string
  ): Promise<void> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    await checkProcedureAccess(this.db, procedureId, treatmentPlanId);

    await this.db.transaction(async (tx) => {
      await tx.delete(treatmentProcedure).where(eq(treatmentProcedure.id, procedureId));

      const newEstimatedCost = await recalculateAndUpdateEstimatedCost(tx, treatmentPlanId);
      await syncLinkedInvoicesTotalAmount(tx, treatmentPlanId, newEstimatedCost);
    });
  }
}
