import { and, asc, count, desc, eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { treatment } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import { buildSearchCondition } from '../../../lib/filters';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import {
  checkTreatmentAccess,
  ensureOrganizationAccess,
  handleTreatmentDuplicateError,
} from './treatments.helpers';
import type {
  CreateTreatmentInput,
  TreatmentQueryFilters,
  TreatmentResponse,
  TreatmentSummary,
  TreatmentSummaryQuery,
  UpdateTreatmentInput,
} from './treatments.schema';

export class TreatmentsService {
  constructor(private db: Database) {}

  async createTreatment(
    activeOrganizationId: string | null,
    input: CreateTreatmentInput
  ): Promise<TreatmentResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    try {
      const [newTreatment] = await this.db
        .insert(treatment)
        .values({
          organizationId,
          name: input.name,
          code: input.code ?? null,
          description: input.description ?? null,
          color: input.color,
          price: input.price,
          sortOrder: input.sortOrder ?? 0,
          isActive: input.isActive ?? true,
        })
        .returning();

      if (!newTreatment) {
        throw new BadRequestException('Failed to create treatment');
      }

      return newTreatment;
    } catch (error) {
      return handleTreatmentDuplicateError(error);
    }
  }

  async getTreatments(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: TreatmentQueryFilters
  ): Promise<PaginatedResponse<TreatmentResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);
    const conditions = [eq(treatment.organizationId, organizationId)];

    if (query.isActive !== undefined) {
      conditions.push(eq(treatment.isActive, query.isActive));
    }

    const searchCondition = buildSearchCondition(query.search, [
      treatment.name,
      treatment.code,
      treatment.description,
    ]);
    if (searchCondition) {
      conditions.push(searchCondition);
    }

    const whereClause = and(...conditions);
    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';
    const sortFieldMap = {
      createdAt: treatment.createdAt,
      updatedAt: treatment.updatedAt,
      name: treatment.name,
      code: treatment.code,
      price: treatment.price,
      sortOrder: treatment.sortOrder,
      isActive: treatment.isActive,
    } as const;

    const orderByField = sortFieldMap[sortBy];

    const [treatments, totalResult] = await Promise.all([
      this.db
        .select()
        .from(treatment)
        .where(whereClause)
        .orderBy(sortDir(orderByField), asc(treatment.name))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(treatment).where(whereClause),
    ]);

    const total = totalResult[0]?.count ?? 0;
    return createPaginatedResponse(treatments, total, page, limit);
  }

  async getTreatmentsSummary(
    activeOrganizationId: string | null,
    query: TreatmentSummaryQuery
  ): Promise<{ data: TreatmentSummary[] }> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const conditions = [eq(treatment.organizationId, organizationId)];

    if (query.isActive !== undefined) {
      conditions.push(eq(treatment.isActive, query.isActive));
    }

    const whereClause = and(...conditions);

    const summaryRows = await this.db
      .select({
        id: treatment.id,
        name: treatment.name,
        code: treatment.code,
        color: treatment.color,
        price: treatment.price,
        isActive: treatment.isActive,
        sortOrder: treatment.sortOrder,
      })
      .from(treatment)
      .where(whereClause)
      .orderBy(asc(treatment.sortOrder), asc(treatment.name));

    return { data: summaryRows };
  }

  async getTreatment(
    activeOrganizationId: string | null,
    treatmentId: string
  ): Promise<TreatmentResponse> {
    await checkTreatmentAccess(this.db, treatmentId, activeOrganizationId);

    const existingTreatment = await this.db.query.treatment.findFirst({
      where: (t, { eq }) => eq(t.id, treatmentId),
    });

    if (!existingTreatment) {
      throw new NotFoundException('Treatment not found', 'TREATMENT_NOT_FOUND');
    }

    return existingTreatment;
  }

  async updateTreatment(
    activeOrganizationId: string | null,
    treatmentId: string,
    input: UpdateTreatmentInput
  ): Promise<TreatmentResponse> {
    await checkTreatmentAccess(this.db, treatmentId, activeOrganizationId);

    const nullableFields: (keyof UpdateTreatmentInput)[] = ['code', 'description'];

    try {
      const [updatedTreatment] = await this.db
        .update(treatment)
        .set(pickDefinedFields(input, nullableFields))
        .where(eq(treatment.id, treatmentId))
        .returning();

      if (!updatedTreatment) {
        throw new BadRequestException('Failed to update treatment');
      }

      return updatedTreatment;
    } catch (error) {
      return handleTreatmentDuplicateError(error);
    }
  }
}
