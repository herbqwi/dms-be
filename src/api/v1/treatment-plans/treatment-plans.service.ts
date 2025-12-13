import { and, count, eq, type SQL, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  dentist,
  invoice,
  patient,
  treatmentPlan,
  treatmentProcedure,
  user,
} from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import {
  checkProcedureAccess,
  checkTreatmentPlanAccess,
  ensureOrganizationAccess,
} from './treatment-plans.helpers';
import type {
  CreateProcedureInput,
  CreateTreatmentPlanInput,
  ProcedureResponse,
  TreatmentPlanResponse,
  TreatmentPlanStatus,
  UpdateProcedureInput,
  UpdateTreatmentPlanInput,
} from './treatment-plans.schema';

interface TreatmentPlanQuery {
  patientId?: string;
  dentistId?: string;
  status?: TreatmentPlanStatus;
}

export class TreatmentPlansService {
  constructor(private db: Database) {}

  async createTreatmentPlan(
    activeOrganizationId: string | null,
    input: CreateTreatmentPlanInput
  ): Promise<TreatmentPlanResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const [newPlan] = await this.db
      .insert(treatmentPlan)
      .values({
        patientId: input.patientId,
        dentistId: input.dentistId,
        title: input.title,
        description: input.description || null,
        toothNumber: input.toothNumber || null,
        status: input.status || 'pending',
        estimatedCost: input.estimatedCost || 0,
        notes: input.notes || null,
        organizationId,
      })
      .returning();

    if (input.procedures && input.procedures.length > 0) {
      await this.db.insert(treatmentProcedure).values(
        input.procedures.map((proc, index) => ({
          treatmentPlanId: newPlan!.id,
          name: proc.name,
          description: proc.description || null,
          toothNumber: proc.toothNumber || null,
          status: proc.status || 'pending',
          stepOrder: proc.stepOrder || index + 1,
          cost: proc.cost || 0,
          notes: proc.notes || null,
        }))
      );
    }

    return this.getTreatmentPlan(activeOrganizationId, newPlan!.id);
  }

  async getTreatmentPlans(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: TreatmentPlanQuery
  ): Promise<PaginatedResponse<Omit<TreatmentPlanResponse, 'procedures'>>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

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

    const plansWithRelations = await this.db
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
        totalPaid: sql<number>`COALESCE((
          SELECT SUM(${invoice.paidAmount})
          FROM ${invoice}
          WHERE ${invoice.treatmentPlanId} = ${treatmentPlan.id}
        ), 0)`.as('total_paid'),
      })
      .from(treatmentPlan)
      .innerJoin(patient, eq(treatmentPlan.patientId, patient.id))
      .innerJoin(dentist, eq(treatmentPlan.dentistId, dentist.id))
      .innerJoin(user, eq(dentist.userId, user.id))
      .where(whereClause)
      .orderBy(treatmentPlan.createdAt)
      .limit(limit)
      .offset(offset);

    const [totalResult] = await this.db
      .select({ count: count() })
      .from(treatmentPlan)
      .where(whereClause);

    const serializedPlans = plansWithRelations.map((row) => ({
      ...serializeModel(row.treatmentPlan),
      totalPaid: Number(row.totalPaid),
      patient: row.patient,
      dentist: {
        id: row.dentist.id,
        user: row.user,
      },
    }));

    const total = totalResult?.count ?? 0;

    return createPaginatedResponse(serializedPlans, total, page, limit);
  }

  async getTreatmentPlan(
    activeOrganizationId: string | null,
    treatmentPlanId: string
  ): Promise<TreatmentPlanResponse> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);

    const result = await this.db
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
        totalPaid: sql<number>`COALESCE((
          SELECT SUM(${invoice.paidAmount})
          FROM ${invoice}
          WHERE ${invoice.treatmentPlanId} = ${treatmentPlan.id}
        ), 0)`.as('total_paid'),
      })
      .from(treatmentPlan)
      .innerJoin(patient, eq(treatmentPlan.patientId, patient.id))
      .innerJoin(dentist, eq(treatmentPlan.dentistId, dentist.id))
      .innerJoin(user, eq(dentist.userId, user.id))
      .where(eq(treatmentPlan.id, treatmentPlanId))
      .limit(1);

    const row = result[0]!;

    const procedures = await this.db.query.treatmentProcedure.findMany({
      where: (procs, { eq }) => eq(procs.treatmentPlanId, treatmentPlanId),
      orderBy: (procs, { asc }) => [asc(procs.stepOrder)],
    });

    return {
      ...serializeModel(row.treatmentPlan),
      totalPaid: Number(row.totalPaid),
      patient: row.patient,
      dentist: {
        id: row.dentist.id,
        user: row.user,
      },
      procedures: procedures.map((p) => serializeModel(p)),
    };
  }

  async updateTreatmentPlan(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    input: UpdateTreatmentPlanInput
  ): Promise<TreatmentPlanResponse> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);

    await this.db
      .update(treatmentPlan)
      .set({
        ...(input.dentistId !== undefined && { dentistId: input.dentistId }),
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && { description: input.description || null }),
        ...(input.toothNumber !== undefined && { toothNumber: input.toothNumber || null }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.estimatedCost !== undefined && { estimatedCost: input.estimatedCost }),
        ...(input.notes !== undefined && { notes: input.notes || null }),
      })
      .where(eq(treatmentPlan.id, treatmentPlanId));

    return this.getTreatmentPlan(activeOrganizationId, treatmentPlanId);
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

    const [maxOrderResult] = await this.db
      .select({ maxOrder: sql<number>`COALESCE(MAX(${treatmentProcedure.stepOrder}), 0)` })
      .from(treatmentProcedure)
      .where(eq(treatmentProcedure.treatmentPlanId, treatmentPlanId));

    const nextOrder = input.stepOrder || (maxOrderResult?.maxOrder ?? 0) + 1;

    const [newProcedure] = await this.db
      .insert(treatmentProcedure)
      .values({
        treatmentPlanId,
        name: input.name,
        description: input.description || null,
        toothNumber: input.toothNumber || null,
        status: input.status || 'pending',
        stepOrder: nextOrder,
        cost: input.cost || 0,
        notes: input.notes || null,
      })
      .returning();

    return serializeModel(newProcedure!);
  }

  async updateProcedure(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    procedureId: string,
    input: UpdateProcedureInput
  ): Promise<ProcedureResponse> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    await checkProcedureAccess(this.db, procedureId, treatmentPlanId);

    const [updatedProcedure] = await this.db
      .update(treatmentProcedure)
      .set({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description || null }),
        ...(input.toothNumber !== undefined && { toothNumber: input.toothNumber || null }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.stepOrder !== undefined && { stepOrder: input.stepOrder }),
        ...(input.cost !== undefined && { cost: input.cost }),
        ...(input.notes !== undefined && { notes: input.notes || null }),
      })
      .where(eq(treatmentProcedure.id, procedureId))
      .returning();

    return serializeModel(updatedProcedure!);
  }

  async deleteProcedure(
    activeOrganizationId: string | null,
    treatmentPlanId: string,
    procedureId: string
  ): Promise<void> {
    await checkTreatmentPlanAccess(this.db, treatmentPlanId, activeOrganizationId);
    await checkProcedureAccess(this.db, procedureId, treatmentPlanId);
    await this.db.delete(treatmentProcedure).where(eq(treatmentProcedure.id, procedureId));
  }
}
