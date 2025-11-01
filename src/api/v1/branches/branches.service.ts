import { count, eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { branch } from '../../../db/schema';
import { serializeModel } from '../../../db/serializers';
import { BadRequestException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import {
  checkBranchAccess,
  ensureClinicAccess,
  handleBranchDuplicateError,
} from './branches.helpers';
import type { BranchResponse, CreateBranchInput, UpdateBranchInput } from './branches.schema';

export class BranchesService {
  constructor(private db: Database) {}

  async createBranch(
    userId: string,
    clinicId: string,
    input: CreateBranchInput
  ): Promise<BranchResponse> {
    await ensureClinicAccess(this.db, clinicId, userId);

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
          clinicId,
        })
        .returning();

      if (!newBranch) {
        throw new BadRequestException('Failed to create branch');
      }

      return serializeModel(newBranch);
    } catch (error) {
      return handleBranchDuplicateError(error);
    }
  }

  async getBranches(
    userId: string,
    clinicId: string,
    page = 1,
    limit = 50
  ): Promise<PaginatedResponse<BranchResponse>> {
    await ensureClinicAccess(this.db, clinicId, userId);

    const offset = calculateOffset(page, limit);

    const [branches, totalResult] = await Promise.all([
      this.db.query.branch.findMany({
        where: (branches, { eq }) => eq(branches.clinicId, clinicId),
        limit,
        offset,
      }),
      this.db.select({ count: count() }).from(branch).where(eq(branch.clinicId, clinicId)),
    ]);

    const serializedBranches = branches.map((b) => serializeModel(b));
    const total = totalResult[0]?.count ?? 0;

    return createPaginatedResponse(serializedBranches, total, page, limit);
  }

  async getBranch(userId: string, branchId: string): Promise<BranchResponse> {
    await checkBranchAccess(this.db, branchId, userId);

    const existingBranch = await this.db.query.branch.findFirst({
      where: (branches, { eq }) => eq(branches.id, branchId),
    });

    return serializeModel(existingBranch!);
  }

  async updateBranch(
    userId: string,
    branchId: string,
    input: UpdateBranchInput
  ): Promise<BranchResponse> {
    await checkBranchAccess(this.db, branchId, userId, true);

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
          updatedAt: new Date(),
        })
        .where(eq(branch.id, branchId))
        .returning();

      if (!updatedBranch) {
        throw new BadRequestException('Failed to update branch');
      }

      return serializeModel(updatedBranch);
    } catch (error) {
      return handleBranchDuplicateError(error);
    }
  }

  async deleteBranch(userId: string, branchId: string): Promise<void> {
    await checkBranchAccess(this.db, branchId, userId, true);

    const existingBranch = await this.db.query.branch.findFirst({
      where: (branches, { eq }) => eq(branches.id, branchId),
    });

    const mainBranchCount = await this.db.query.branch.findMany({
      where: (branches, { and, eq }) =>
        and(eq(branches.clinicId, existingBranch!.clinicId), eq(branches.isMain, true)),
    });

    if (existingBranch!.isMain && mainBranchCount.length === 1) {
      throw new BadRequestException('Cannot delete the only main branch');
    }

    await this.db.delete(branch).where(eq(branch.id, branchId));
  }
}
