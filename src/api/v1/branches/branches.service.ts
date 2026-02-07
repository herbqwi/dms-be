import { and, asc, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';

import { ERROR_MESSAGES } from '../../../config/constants';
import type { Database } from '../../../db';
import { appointment, branch, treatmentPlan } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkSubscriptionLimit, type SubscriptionCache } from '../../../lib/subscription-limits';
import {
  checkBranchAccess,
  ensureOrganizationAccess,
  handleBranchDuplicateError,
} from './branches.helpers';
import type {
  BranchQueryFilters,
  BranchResponse,
  CreateBranchInput,
  UpdateBranchInput,
} from './branches.schema';

export class BranchesService {
  constructor(private db: Database) {}

  private async deleteFutureTreatmentPlansForBranch(
    tx: Parameters<Parameters<Database['transaction']>[0]>[0],
    organizationId: string,
    branchId: string
  ): Promise<void> {
    const hasFutureActivity = sql`(
      EXISTS (
        SELECT 1
        FROM "appointment" a
        WHERE a."treatment_plan_id" = ${treatmentPlan.id}
          AND a."start_time" > NOW()
      )
      OR EXISTS (
        SELECT 1
        FROM "treatment_procedure" p
        WHERE p."treatment_plan_id" = ${treatmentPlan.id}
          AND p."scheduled_at" > NOW()
      )
    )`;

    const hasPastOrCurrentActivity = sql`(
      EXISTS (
        SELECT 1
        FROM "appointment" a
        WHERE a."treatment_plan_id" = ${treatmentPlan.id}
          AND a."start_time" <= NOW()
      )
      OR EXISTS (
        SELECT 1
        FROM "treatment_procedure" p
        WHERE p."treatment_plan_id" = ${treatmentPlan.id}
          AND p."scheduled_at" <= NOW()
      )
    )`;

    const plansToDelete = await tx
      .select({ id: treatmentPlan.id })
      .from(treatmentPlan)
      .where(
        and(
          eq(treatmentPlan.organizationId, organizationId),
          eq(treatmentPlan.branchId, branchId),
          or(hasFutureActivity, inArray(treatmentPlan.status, ['pending', 'in_progress'])),
          sql`NOT ${hasPastOrCurrentActivity}`
        )
      );

    const planIds = plansToDelete.map((plan) => plan.id);
    if (planIds.length === 0) {
      return;
    }

    await tx
      .delete(appointment)
      .where(
        and(
          eq(appointment.organizationId, organizationId),
          inArray(appointment.treatmentPlanId, planIds)
        )
      );

    await tx
      .delete(treatmentPlan)
      .where(and(eq(treatmentPlan.organizationId, organizationId), inArray(treatmentPlan.id, planIds)));
  }

  async createBranch(
    activeOrganizationId: string | null,
    input: CreateBranchInput,
    cache?: SubscriptionCache
  ): Promise<BranchResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkSubscriptionLimit(this.db, organizationId, 'branches', cache);

    try {
      const [newBranch] = await this.db
        .insert(branch)
        .values({
          name: input.name,
          code: input.code,
          phone: input.phone || null,
          email: input.email || null,
          address: input.address || null,
          city: input.city || null,
          state: input.state || null,
          postalCode: input.postalCode || null,
          country: input.country || null,
          isMain: input.isMain ?? false,
          isActive: input.isActive ?? true,
          organizationId,
        })
        .returning();

      if (!newBranch) {
        throw new BadRequestException(ERROR_MESSAGES.BRANCH_CREATE_FAILED);
      }

      return newBranch;
    } catch (error) {
      return handleBranchDuplicateError(error);
    }
  }

  async getBranches(
    activeOrganizationId: string | null,
    page = 1,
    limit = 50,
    query: BranchQueryFilters = {}
  ): Promise<PaginatedResponse<BranchResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const offset = calculateOffset(page, limit);

    const conditions = [eq(branch.organizationId, organizationId)];

    if (query.search) {
      conditions.push(
        or(ilike(branch.name, `%${query.search}%`), ilike(branch.code, `%${query.search}%`))!
      );
    }

    if (query.isActive !== undefined) {
      conditions.push(eq(branch.isActive, query.isActive));
    }

    if (query.isMain !== undefined) {
      conditions.push(eq(branch.isMain, query.isMain));
    }

    const whereClause = and(...conditions);

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const sortFieldMap = {
      createdAt: branch.createdAt,
      name: branch.name,
      phone: branch.phone,
      address: branch.address,
      isActive: branch.isActive,
    } as const;

    const orderByField = sortFieldMap[sortBy];

    const [branches, totalResult] = await Promise.all([
      this.db
        .select()
        .from(branch)
        .where(whereClause)
        .orderBy(sortDir(orderByField))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(branch).where(whereClause),
    ]);

    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(branches, total, page, limit);
  }

  async getBranch(activeOrganizationId: string | null, branchId: string): Promise<BranchResponse> {
    await checkBranchAccess(this.db, branchId, activeOrganizationId);

    const existingBranch = await this.db.query.branch.findFirst({
      where: (branches, { eq }) => eq(branches.id, branchId),
    });

    if (!existingBranch) {
      throw new NotFoundException('Branch not found');
    }

    return existingBranch;
  }

  async updateBranch(
    activeOrganizationId: string | null,
    branchId: string,
    input: UpdateBranchInput
  ): Promise<BranchResponse> {
    await checkBranchAccess(this.db, branchId, activeOrganizationId);

    const nullableFields: (keyof UpdateBranchInput)[] = [
      'name',
      'code',
      'phone',
      'email',
      'address',
      'city',
      'state',
      'postalCode',
      'country',
      'isMain',
      'isActive',
    ];

    try {
      const [updatedBranch] = await this.db
        .update(branch)
        .set(pickDefinedFields(input, nullableFields))
        .where(eq(branch.id, branchId))
        .returning();

      if (!updatedBranch) {
        throw new BadRequestException(ERROR_MESSAGES.BRANCH_UPDATE_FAILED);
      }

      return updatedBranch;
    } catch (error) {
      return handleBranchDuplicateError(error);
    }
  }

  async deleteBranch(activeOrganizationId: string | null, branchId: string): Promise<void> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkBranchAccess(this.db, branchId, organizationId);

    const existingBranch = await this.db.query.branch.findFirst({
      where: and(eq(branch.id, branchId), eq(branch.organizationId, organizationId)),
    });

    if (!existingBranch) {
      throw new NotFoundException('Branch not found');
    }

    if (existingBranch.isMain && existingBranch.isActive) {
      const [mainBranchCountResult] = await this.db
        .select({ count: count() })
        .from(branch)
        .where(
          and(
            eq(branch.organizationId, existingBranch.organizationId),
            eq(branch.isMain, true),
            eq(branch.isActive, true)
          )
        );

      const mainBranchCount = mainBranchCountResult?.count ?? 0;
      if (mainBranchCount === 1) {
        throw new BadRequestException(ERROR_MESSAGES.BRANCH_DELETE_MAIN_ONLY);
      }
    }

    await this.db.transaction(async (tx) => {
      await this.deleteFutureTreatmentPlansForBranch(tx, organizationId, branchId);

      await tx
        .update(branch)
        .set({ isActive: false })
        .where(and(eq(branch.id, branchId), eq(branch.organizationId, organizationId)));
    });
  }
}
