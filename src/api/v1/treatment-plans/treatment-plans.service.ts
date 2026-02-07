import { addMinutes } from 'date-fns';
import { and, asc, count, desc, eq, inArray, type SQL, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  appointment,
  branch,
  dentist,
  invoice,
  patient,
  paymentDistribution,
  treatment,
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
  getTreatmentPlanReadOnlyReasons,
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

const DEFAULT_APPOINTMENT_DURATION_MINUTES = 30;

type DbOrTx = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

type ProcedureToothData = {
  toothNumber: number;
  status: 'healthy' | 'warning' | 'danger';
  comment?: string | null;
  treatmentIds?: string[];
};

type ProcedureTeethData = Record<string, ProcedureToothData>;

const isObjectRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const collectTreatmentIdsFromTeethData = (teethData: unknown): string[] => {
  if (!isObjectRecord(teethData)) {
    return [];
  }

  const treatmentIds = new Set<string>();
  for (const toothEntry of Object.values(teethData)) {
    if (!isObjectRecord(toothEntry)) {
      continue;
    }
    const ids = toothEntry.treatmentIds;
    if (!Array.isArray(ids)) {
      continue;
    }
    for (const id of ids) {
      if (typeof id === 'string' && id.length > 0) {
        treatmentIds.add(id);
      }
    }
  }

  return [...treatmentIds];
};

async function validateTreatmentAssignments(
  db: DbOrTx,
  organizationId: string,
  nextTeethData: unknown,
  previousTeethData?: unknown
): Promise<void> {
  const nextTreatmentIds = collectTreatmentIdsFromTeethData(nextTeethData);
  if (nextTreatmentIds.length === 0) {
    return;
  }

  const existingTreatments = await db
    .select({
      id: treatment.id,
      isActive: treatment.isActive,
    })
    .from(treatment)
    .where(
      and(
        eq(treatment.organizationId, organizationId),
        inArray(treatment.id, nextTreatmentIds)
      )
    );

  if (existingTreatments.length !== nextTreatmentIds.length) {
    throw new BadRequestException(
      'One or more treatments are invalid for this organization',
      'INVALID_TREATMENT_ASSIGNMENT'
    );
  }

  const existingById = new Map(existingTreatments.map((item) => [item.id, item]));
  const previousIds = new Set(collectTreatmentIdsFromTeethData(previousTeethData));

  for (const treatmentId of nextTreatmentIds) {
    const treatmentRow = existingById.get(treatmentId);
    if (!treatmentRow) {
      continue;
    }

    if (!treatmentRow.isActive && !previousIds.has(treatmentId)) {
      throw new BadRequestException(
        'Inactive treatments cannot be newly assigned',
        'INACTIVE_TREATMENT_ASSIGNMENT'
      );
    }
  }
}

async function createAppointmentForProcedure(
  db: DbOrTx,
  organizationId: string,
  treatmentPlanId: string,
  procedureId: string,
  patientId: string,
  dentistId: string,
  branchId: string | null,
  scheduledAt: Date,
  title: string | null,
  notes: string | null
): Promise<void> {
  const startTime = scheduledAt;
  const endTime = addMinutes(startTime, DEFAULT_APPOINTMENT_DURATION_MINUTES);

  await db.insert(appointment).values({
    organizationId,
    patientId,
    dentistId,
    branchId,
    treatmentPlanId,
    procedureId,
    title,
    startTime,
    endTime,
    status: 'scheduled',
    notes,
  });
}

async function deleteAppointmentForProcedure(db: DbOrTx, procedureId: string): Promise<void> {
  await db.delete(appointment).where(eq(appointment.procedureId, procedureId));
}

export class TreatmentPlansService {
  constructor(private db: Database) {}

  private async assertBranchIsActive(
    organizationId: string,
    branchId: string | null | undefined
  ): Promise<void> {
    if (!branchId) {
      return;
    }

    const branchRecord = await this.db.query.branch.findFirst({
      where: and(eq(branch.id, branchId), eq(branch.organizationId, organizationId)),
      columns: { id: true, isActive: true },
    });

    if (!branchRecord) {
      throw new BadRequestException('Branch not found in this organization', 'BRANCH_NOT_FOUND');
    }

    if (!branchRecord.isActive) {
      throw new BadRequestException(
        'Cannot modify treatment plan because branch is archived',
        'BRANCH_ARCHIVED'
      );
    }
  }

  private async getTreatmentPlanState(treatmentPlanId: string): Promise<{
    branchId: string | null;
    branchIsActive: boolean | null;
  }> {
    const [planState] = await this.db
      .select({
        branchId: treatmentPlan.branchId,
        branchIsActive: branch.isActive,
      })
      .from(treatmentPlan)
      .leftJoin(branch, eq(treatmentPlan.branchId, branch.id))
      .where(eq(treatmentPlan.id, treatmentPlanId))
      .limit(1);

    if (!planState) {
      throw new BadRequestException('Treatment plan not found');
    }

    return {
      branchId: planState.branchId,
      branchIsActive: planState.branchIsActive,
    };
  }

  private async assertTreatmentPlanWritable(treatmentPlanId: string): Promise<void> {
    const planState = await this.getTreatmentPlanState(treatmentPlanId);
    const readOnlyReasons = getTreatmentPlanReadOnlyReasons(
      planState.branchId,
      planState.branchIsActive
    );

    if (readOnlyReasons.length > 0) {
      throw new BadRequestException(
        'Cannot modify a read-only treatment plan',
        'TREATMENT_PLAN_READ_ONLY',
        {
          reasons: readOnlyReasons,
        }
      );
    }
  }

  async createTreatmentPlan(
    activeOrganizationId: string | null,
    input: CreateTreatmentPlanInput
  ): Promise<TreatmentPlanResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await this.assertBranchIsActive(organizationId, input.branchId);

    const proceduresTotalCost =
      input.procedures?.reduce((sum, proc) => sum + (proc.cost || 0), 0) ?? 0;
    const estimatedCost =
      input.procedures && input.procedures.length > 0
        ? proceduresTotalCost
        : input.estimatedCost || 0;

    if (input.procedures?.length) {
      for (const procedureInput of input.procedures) {
        await validateTreatmentAssignments(
          this.db,
          organizationId,
          procedureInput.teethData as ProcedureTeethData | null | undefined
        );
      }
    }

    const newPlan = await this.db.transaction(async (tx) => {
      const [plan] = await tx
        .insert(treatmentPlan)
        .values({
          patientId: input.patientId,
          dentistId: input.dentistId,
          branchId: input.branchId || null,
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
        const insertedProcedures = await tx
          .insert(treatmentProcedure)
          .values(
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
          )
          .returning();

        for (let i = 0; i < insertedProcedures.length; i++) {
          const proc = insertedProcedures[i];
          const inputProc = input.procedures[i];
          if (proc && inputProc?.scheduledAt) {
            await createAppointmentForProcedure(
              tx,
              organizationId,
              plan.id,
              proc.id,
              input.patientId,
              inputProc.dentistId || input.dentistId,
              input.branchId || null,
              inputProc.scheduledAt,
              inputProc.name || null,
              inputProc.notes || null
            );
          }
        }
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

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const sortFieldMap = {
      createdAt: treatmentPlan.createdAt,
      title: treatmentPlan.title,
      status: treatmentPlan.status,
      estimatedCost: treatmentPlan.estimatedCost,
      balance: sql`(${treatmentPlan.estimatedCost} - total_paid)`,
      dentistName: user.name,
    } as const;

    const orderByField = sortFieldMap[sortBy];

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
          branch: {
            isActive: branch.isActive,
          },
          totalPaid: sql<number>`COALESCE(${sum(invoice.paidAmount)}, 0)::integer`.as('total_paid'),
        })
        .from(treatmentPlan)
        .innerJoin(patient, eq(treatmentPlan.patientId, patient.id))
        .innerJoin(dentist, eq(treatmentPlan.dentistId, dentist.id))
        .innerJoin(user, eq(dentist.userId, user.id))
        .leftJoin(branch, eq(treatmentPlan.branchId, branch.id))
        .leftJoin(invoice, eq(invoice.treatmentPlanId, treatmentPlan.id))
        .where(whereClause)
        .groupBy(
          treatmentPlan.id,
          patient.id,
          patient.firstName,
          patient.lastName,
          dentist.id,
          user.id,
          user.name,
          branch.isActive
        )
        .orderBy(sortDir(orderByField))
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

        const allProcedureIds = allProcedures.map((p) => p.id);
        const procedurePaidAmountsMap = new Map<string, number>();

        if (allProcedureIds.length > 0) {
          const paidAmounts = await this.db
            .select({
              procedureId: paymentDistribution.procedureId,
              totalPaid: sum(paymentDistribution.amount),
            })
            .from(paymentDistribution)
            .where(inArray(paymentDistribution.procedureId, allProcedureIds))
            .groupBy(paymentDistribution.procedureId);

          for (const dist of paidAmounts) {
            if (dist.procedureId) {
              procedurePaidAmountsMap.set(dist.procedureId, Number(dist.totalPaid) || 0);
            }
          }
        }

        for (const proc of allProcedures) {
          const existing = proceduresMap.get(proc.treatmentPlanId) ?? [];
          existing.push({
            ...proc,
            paidAmount: procedurePaidAmountsMap.get(proc.id) ?? 0,
          });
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

    const serializedPlans = plansWithRelations.map((row) => {
      const readOnlyReasons = getTreatmentPlanReadOnlyReasons(
        row.treatmentPlan.branchId,
        row.branch?.isActive
      );

      return {
        ...row.treatmentPlan,
        totalPaid: Number(row.totalPaid),
        patient: row.patient,
        dentist: {
          id: row.dentist.id,
          user: row.user,
        },
        procedures: includeProcedures ? (proceduresMap.get(row.treatmentPlan.id) ?? []) : undefined,
        invoice: invoicesMap.get(row.treatmentPlan.id) ?? null,
        isReadOnly: readOnlyReasons.length > 0,
        readOnlyReasons,
      };
    });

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
    await this.assertTreatmentPlanWritable(treatmentPlanId);
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await this.assertBranchIsActive(organizationId, input.branchId);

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
      'branchId',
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
    await this.assertTreatmentPlanWritable(treatmentPlanId);

    await this.db.transaction(async (tx) => {
      const linkedInvoice = await tx.query.invoice.findFirst({
        where: (inv, { eq: eqOp }) => eqOp(inv.treatmentPlanId, treatmentPlanId),
        columns: { id: true, paidAmount: true },
      });

      if (linkedInvoice && linkedInvoice.paidAmount > 0) {
        throw new BadRequestException(
          'Cannot delete treatment plan with payments. Refund payments first.',
          'TREATMENT_PLAN_HAS_PAYMENTS'
        );
      }

      await tx.delete(appointment).where(eq(appointment.treatmentPlanId, treatmentPlanId));

      if (linkedInvoice) {
        await tx.delete(invoice).where(eq(invoice.id, linkedInvoice.id));
      }

      await tx.delete(treatmentPlan).where(eq(treatmentPlan.id, treatmentPlanId));
    });
  }

  async addProcedure(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    input: CreateProcedureInput
  ): Promise<ProcedureResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    await this.assertTreatmentPlanWritable(treatmentPlanId);

    await validateTreatmentAssignments(
      this.db,
      organizationId,
      input.teethData as ProcedureTeethData | null | undefined
    );

    return this.db.transaction(async (tx) => {
      const [planDetails] = await tx
        .select({
          patientId: treatmentPlan.patientId,
          dentistId: treatmentPlan.dentistId,
          branchId: treatmentPlan.branchId,
        })
        .from(treatmentPlan)
        .where(eq(treatmentPlan.id, treatmentPlanId))
        .limit(1);

      if (!planDetails) {
        throw new BadRequestException('Treatment plan not found');
      }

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

      if (input.scheduledAt) {
        await createAppointmentForProcedure(
          tx,
          organizationId,
          treatmentPlanId,
          newProcedure.id,
          planDetails.patientId,
          input.dentistId || planDetails.dentistId,
          planDetails.branchId,
          input.scheduledAt,
          input.name || null,
          input.notes || null
        );
      }

      const newEstimatedCost = await recalculateAndUpdateEstimatedCost(tx, treatmentPlanId);
      await syncLinkedInvoicesTotalAmount(tx, treatmentPlanId, newEstimatedCost);

      return {
        ...newProcedure,
        paidAmount: 0,
      };
    });
  }

  async updateProcedure(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    procedureId: string,
    input: UpdateProcedureInput
  ): Promise<ProcedureResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    await checkProcedureAccess(this.db, procedureId, treatmentPlanId);
    await this.assertTreatmentPlanWritable(treatmentPlanId);

    const nullableFields: (keyof UpdateProcedureInput)[] = [
      'description',
      'toothNumber',
      'notes',
      'dentistId',
      'teethData',
      'scheduledAt',
    ];

    return this.db.transaction(async (tx) => {
      const [planDetails] = await tx
        .select({
          patientId: treatmentPlan.patientId,
          dentistId: treatmentPlan.dentistId,
          branchId: treatmentPlan.branchId,
        })
        .from(treatmentPlan)
        .where(eq(treatmentPlan.id, treatmentPlanId))
        .limit(1);

      if (!planDetails) {
        throw new BadRequestException('Treatment plan not found');
      }

      if ('teethData' in input) {
        const [existingProcedure] = await tx
          .select({
            teethData: treatmentProcedure.teethData,
          })
          .from(treatmentProcedure)
          .where(eq(treatmentProcedure.id, procedureId))
          .limit(1);

        await validateTreatmentAssignments(
          tx,
          organizationId,
          input.teethData as ProcedureTeethData | null | undefined,
          existingProcedure?.teethData
        );
      }

      const [updatedProcedure] = await tx
        .update(treatmentProcedure)
        .set(pickDefinedFields(input, nullableFields))
        .where(eq(treatmentProcedure.id, procedureId))
        .returning();

      if (!updatedProcedure) {
        throw new BadRequestException('Failed to update procedure');
      }

      if ('scheduledAt' in input) {
        const [existingAppointment] = await tx
          .select({ id: appointment.id })
          .from(appointment)
          .where(eq(appointment.procedureId, procedureId))
          .limit(1);

        if (input.scheduledAt) {
          const startTime = input.scheduledAt;
          const endTime = addMinutes(startTime, DEFAULT_APPOINTMENT_DURATION_MINUTES);

          if (existingAppointment) {
            await tx
              .update(appointment)
              .set({
                startTime,
                endTime,
                title: input.name || null,
                notes: input.notes || null,
                ...(input.dentistId && { dentistId: input.dentistId }),
              })
              .where(eq(appointment.id, existingAppointment.id));
          } else {
            await createAppointmentForProcedure(
              tx,
              organizationId,
              treatmentPlanId,
              procedureId,
              planDetails.patientId,
              input.dentistId || planDetails.dentistId,
              planDetails.branchId,
              input.scheduledAt,
              input.name || null,
              input.notes || null
            );
          }
        } else if (existingAppointment) {
          await tx.delete(appointment).where(eq(appointment.id, existingAppointment.id));
        }
      }

      if (input.cost !== undefined) {
        const newEstimatedCost = await recalculateAndUpdateEstimatedCost(tx, treatmentPlanId);
        await syncLinkedInvoicesTotalAmount(tx, treatmentPlanId, newEstimatedCost);
      }

      const [paidAmountResult] = await tx
        .select({
          totalPaid: sum(paymentDistribution.amount),
        })
        .from(paymentDistribution)
        .where(eq(paymentDistribution.procedureId, procedureId));

      return {
        ...updatedProcedure,
        paidAmount: Number(paidAmountResult?.totalPaid) || 0,
      };
    });
  }

  async deleteProcedure(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    procedureId: string
  ): Promise<void> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    await checkProcedureAccess(this.db, procedureId, treatmentPlanId);
    await this.assertTreatmentPlanWritable(treatmentPlanId);

    await this.db.transaction(async (tx) => {
      await deleteAppointmentForProcedure(tx, procedureId);

      await tx.delete(treatmentProcedure).where(eq(treatmentProcedure.id, procedureId));

      const newEstimatedCost = await recalculateAndUpdateEstimatedCost(tx, treatmentPlanId);
      await syncLinkedInvoicesTotalAmount(tx, treatmentPlanId, newEstimatedCost);
    });
  }
}
