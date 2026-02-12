import { and, count, desc, eq, inArray, or, sql } from 'drizzle-orm';

import { ERROR_MESSAGES } from '../../../config/constants';
import type { Database } from '../../../db';
import { branch, visit } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import { buildSimpleConditions, compileFilteredQuery } from '../../../lib/filters';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkSubscriptionLimit, type SubscriptionCache } from '../../../lib/subscription-limits';
import {
  BRANCH_FILTER_REGISTRY,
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

  private async cancelFutureVisitsForBranch(
    tx: Parameters<Parameters<Database['transaction']>[0]>[0],
    organizationId: string,
    branchId: string
  ): Promise<void> {
    await tx
      .update(visit)
      .set({ status: 'cancelled' })
      .where(
        and(
          eq(visit.organizationId, organizationId),
          eq(visit.branchId, branchId),
          inArray(visit.status, ['draft', 'scheduled', 'confirmed']),
          or(sql`${visit.scheduledAt} > NOW()`, sql`${visit.scheduledAt} IS NULL`)
        )
      );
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

    const legacyConditions = buildSimpleConditions(BRANCH_FILTER_REGISTRY, {
      isActive: query.isActive,
      isMain: query.isMain,
    });

    const { where: whereClause, orderBy } = compileFilteredQuery(
      BRANCH_FILTER_REGISTRY,
      {
        search: query.search,
        filter: query.filter,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      [eq(branch.organizationId, organizationId), ...legacyConditions]
    );

    const [branches, totalResult] = await Promise.all([
      this.db
        .select()
        .from(branch)
        .where(whereClause)
        .orderBy(...(orderBy.length > 0 ? orderBy : [desc(branch.createdAt)]))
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
      await this.cancelFutureVisitsForBranch(tx, organizationId, branchId);

      await tx
        .update(branch)
        .set({ isActive: false })
        .where(and(eq(branch.id, branchId), eq(branch.organizationId, organizationId)));
    });
  }
}
