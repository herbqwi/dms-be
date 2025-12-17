import { and, count, eq, ilike, or } from 'drizzle-orm';

import { ERROR_MESSAGES } from '../../../config/constants';
import type { Database } from '../../../db';
import { branch } from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { checkSubscriptionLimit } from '../../../lib/subscription-limits';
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

  async createBranch(
    activeOrganizationId: string | null,
    input: CreateBranchInput
  ): Promise<BranchResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    await checkSubscriptionLimit(this.db, organizationId, 'branches');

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

      return serializeModel(newBranch);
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

    const [branches, totalResult] = await Promise.all([
      this.db.query.branch.findMany({
        where: whereClause,
        limit,
        offset,
      }),
      this.db.select({ count: count() }).from(branch).where(whereClause),
    ]);

    const serializedBranches = branches.map((b) => serializeModel(b));
    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(serializedBranches, total, page, limit);
  }

  async getBranch(activeOrganizationId: string | null, branchId: string): Promise<BranchResponse> {
    await checkBranchAccess(this.db, branchId, activeOrganizationId);

    const existingBranch = await this.db.query.branch.findFirst({
      where: (branches, { eq }) => eq(branches.id, branchId),
    });

    return serializeModel(existingBranch!);
  }

  async updateBranch(
    activeOrganizationId: string | null,
    branchId: string,
    input: UpdateBranchInput
  ): Promise<BranchResponse> {
    await checkBranchAccess(this.db, branchId, activeOrganizationId);

    const existingBranch = await this.db.query.branch.findFirst({
      where: (branches, { eq }) => eq(branches.id, branchId),
    });

    try {
      const [updatedBranch] = await this.db
        .update(branch)
        .set({
          name: input.name ?? existingBranch!.name,
          code: input.code ?? existingBranch!.code,
          phone: input.phone ?? existingBranch!.phone,
          email: input.email ?? existingBranch!.email,
          address: input.address ?? existingBranch!.address,
          city: input.city ?? existingBranch!.city,
          state: input.state ?? existingBranch!.state,
          postalCode: input.postalCode ?? existingBranch!.postalCode,
          country: input.country ?? existingBranch!.country,
          isMain: input.isMain ?? existingBranch!.isMain,
          isActive: input.isActive ?? existingBranch!.isActive,
        })
        .where(eq(branch.id, branchId))
        .returning();

      if (!updatedBranch) {
        throw new BadRequestException(ERROR_MESSAGES.BRANCH_UPDATE_FAILED);
      }

      return serializeModel(updatedBranch);
    } catch (error) {
      return handleBranchDuplicateError(error);
    }
  }

  async deleteBranch(activeOrganizationId: string | null, branchId: string): Promise<void> {
    await checkBranchAccess(this.db, branchId, activeOrganizationId);

    const existingBranch = await this.db.query.branch.findFirst({
      where: (branches, { eq }) => eq(branches.id, branchId),
    });

    if (existingBranch!.isMain) {
      const [mainBranchCountResult] = await this.db
        .select({ count: count() })
        .from(branch)
        .where(
          and(eq(branch.organizationId, existingBranch!.organizationId), eq(branch.isMain, true))
        );

      const mainBranchCount = mainBranchCountResult?.count ?? 0;
      if (mainBranchCount === 1) {
        throw new BadRequestException(ERROR_MESSAGES.BRANCH_DELETE_MAIN_ONLY);
      }
    }

    await this.db.delete(branch).where(eq(branch.id, branchId));
  }
}
