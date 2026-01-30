import { and, count, desc, eq, ilike, inArray, or, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import { branch, branchStock, procedureStockItem, stockItem } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkStockItemAccess, ensureOrganizationAccess } from './stock.helpers';
import type {
  AddBranchStockInput,
  BranchStockInput,
  BranchStockResponse,
  CreateStockItemInput,
  StockItemQueryFilters,
  StockItemResponse,
  UpdateBranchStockInput,
  UpdateStockItemInput,
} from './stock.schema';

export class StockService {
  constructor(private db: Database) {}

  async createStockItem(
    activeOrganizationId: string | null,
    input: CreateStockItemInput
  ): Promise<StockItemResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    return await this.db.transaction(async (tx) => {
      // Create the stock item
      const [newStockItem] = await tx
        .insert(stockItem)
        .values({
          organizationId,
          name: input.name,
          category: input.category || null,
          imageUrl: input.imageUrl || null,
          sku: input.sku || null,
          vendor: input.vendor || null,
          description: input.description || null,
          tags: input.tags || null,
          assetValue: input.assetValue ?? 0,
        })
        .returning();

      if (!newStockItem) {
        throw new BadRequestException('Failed to create stock item');
      }

      // Create branch stocks if provided
      const branchStocks: BranchStockResponse[] = [];
      if (input.branchStocks && input.branchStocks.length > 0) {
        for (const bs of input.branchStocks) {
          const [newBranchStock] = await tx
            .insert(branchStock)
            .values({
              stockItemId: newStockItem.id,
              branchId: bs.branchId,
              quantity: bs.quantity,
              status: bs.status,
            })
            .returning();

          if (newBranchStock) {
            branchStocks.push(this.serializeBranchStock(newBranchStock));
          }
        }
      }

      return {
        ...this.serializeStockItem(newStockItem),
        branchStocks,
        totalQuantity: branchStocks.reduce((sum, bs) => sum + bs.quantity, 0),
      };
    });
  }

  async getStockItems(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: StockItemQueryFilters
  ): Promise<PaginatedResponse<StockItemResponse & { quantity?: number; status?: string }>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const conditions = [eq(stockItem.organizationId, organizationId)];

    if (query.search) {
      conditions.push(
        or(
          ilike(stockItem.name, `%${query.search}%`),
          ilike(stockItem.sku, `%${query.search}%`),
          ilike(stockItem.vendor, `%${query.search}%`),
          ilike(stockItem.category, `%${query.search}%`)
        )!
      );
    }

    if (query.category) {
      conditions.push(eq(stockItem.category, query.category));
    }

    if (query.vendor) {
      conditions.push(eq(stockItem.vendor, query.vendor));
    }

    const whereClause = and(...conditions);

    // If filtering by branch or status, we need to join with branch_stock
    if (query.branchId || query.status) {
      const branchConditions = [];
      if (query.branchId) {
        branchConditions.push(eq(branchStock.branchId, query.branchId));
      }
      if (query.status) {
        branchConditions.push(eq(branchStock.status, query.status));
      }

      const [items, totalResult] = await Promise.all([
        this.db
          .select({
            stockItem: stockItem,
            quantity: branchStock.quantity,
            status: branchStock.status,
          })
          .from(stockItem)
          .innerJoin(branchStock, eq(branchStock.stockItemId, stockItem.id))
          .where(and(whereClause, ...branchConditions))
          .orderBy(desc(stockItem.createdAt))
          .limit(limit)
          .offset(offset),
        this.db
          .select({ count: count() })
          .from(stockItem)
          .innerJoin(branchStock, eq(branchStock.stockItemId, stockItem.id))
          .where(and(whereClause, ...branchConditions)),
      ]);

      const serializedItems = items.map((row) => ({
        ...this.serializeStockItem(row.stockItem),
        quantity: row.quantity,
        status: row.status,
      }));

      return createPaginatedResponse(serializedItems, totalResult[0]?.count ?? 0, page, limit);
    }

    // Default query without branch filter - aggregate quantities
    const [items, totalResult] = await Promise.all([
      this.db
        .select({
          stockItem: stockItem,
          totalQuantity: sql<number>`COALESCE(${sum(branchStock.quantity)}, 0)::integer`.as(
            'total_quantity'
          ),
        })
        .from(stockItem)
        .leftJoin(branchStock, eq(branchStock.stockItemId, stockItem.id))
        .where(whereClause)
        .groupBy(stockItem.id)
        .orderBy(desc(stockItem.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(stockItem).where(whereClause),
    ]);

    const serializedItems = items.map((row) => ({
      ...this.serializeStockItem(row.stockItem),
      totalQuantity: Number(row.totalQuantity),
    }));

    return createPaginatedResponse(serializedItems, totalResult[0]?.count ?? 0, page, limit);
  }

  async getStockItem(
    activeOrganizationId: string | null,
    stockItemId: string
  ): Promise<StockItemResponse> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    const item = await this.db.query.stockItem.findFirst({
      where: (s, { eq }) => eq(s.id, stockItemId),
      with: {
        branchStocks: {
          with: {
            branch: {
              columns: { name: true },
            },
          },
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Stock item not found');
    }

    const branchStocks = item.branchStocks.map((bs) => ({
      ...this.serializeBranchStock(bs),
      branchName: bs.branch?.name,
    }));

    return {
      ...this.serializeStockItem(item),
      branchStocks,
      totalQuantity: branchStocks.reduce((sum, bs) => sum + bs.quantity, 0),
    };
  }

  async updateStockItem(
    activeOrganizationId: string | null,
    stockItemId: string,
    input: UpdateStockItemInput
  ): Promise<StockItemResponse> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    const nullableFields: (keyof UpdateStockItemInput)[] = [
      'category',
      'imageUrl',
      'sku',
      'vendor',
      'description',
      'tags',
    ];

    const updateData = pickDefinedFields(input, nullableFields);

    const [updatedItem] = await this.db
      .update(stockItem)
      .set(updateData)
      .where(eq(stockItem.id, stockItemId))
      .returning();

    if (!updatedItem) {
      throw new BadRequestException('Failed to update stock item');
    }

    // Fetch with branch stocks
    return this.getStockItem(activeOrganizationId, stockItemId);
  }

  async deleteStockItem(activeOrganizationId: string | null, stockItemId: string): Promise<void> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    // Check if stock item is used in any procedures
    const usedInProcedures = await this.db.query.procedureStockItem.findFirst({
      where: (psi, { eq }) => eq(psi.stockItemId, stockItemId),
    });

    if (usedInProcedures) {
      throw new BadRequestException(
        'Cannot delete stock item that is assigned to treatment procedures'
      );
    }

    await this.db.delete(stockItem).where(eq(stockItem.id, stockItemId));
  }

  // Branch stock methods
  async getBranchStocks(
    activeOrganizationId: string | null,
    stockItemId: string
  ): Promise<BranchStockResponse[]> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    const stocks = await this.db
      .select({
        branchStock: branchStock,
        branchName: branch.name,
      })
      .from(branchStock)
      .innerJoin(branch, eq(branch.id, branchStock.branchId))
      .where(eq(branchStock.stockItemId, stockItemId));

    return stocks.map((row) => ({
      ...this.serializeBranchStock(row.branchStock),
      branchName: row.branchName,
    }));
  }

  async addBranchStock(
    activeOrganizationId: string | null,
    stockItemId: string,
    input: AddBranchStockInput
  ): Promise<BranchStockResponse> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    // Check if branch stock already exists
    const existing = await this.db.query.branchStock.findFirst({
      where: (bs, { and, eq }) =>
        and(eq(bs.stockItemId, stockItemId), eq(bs.branchId, input.branchId)),
    });

    if (existing) {
      throw new BadRequestException('Stock already exists for this branch');
    }

    const [newBranchStock] = await this.db
      .insert(branchStock)
      .values({
        stockItemId,
        branchId: input.branchId,
        quantity: input.quantity,
        status: input.status,
      })
      .returning();

    if (!newBranchStock) {
      throw new BadRequestException('Failed to add branch stock');
    }

    // Get branch name
    const branchData = await this.db.query.branch.findFirst({
      where: (b, { eq }) => eq(b.id, input.branchId),
      columns: { name: true },
    });

    return {
      ...this.serializeBranchStock(newBranchStock),
      branchName: branchData?.name,
    };
  }

  async updateBranchStock(
    activeOrganizationId: string | null,
    stockItemId: string,
    branchId: string,
    input: UpdateBranchStockInput
  ): Promise<BranchStockResponse> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    const existing = await this.db.query.branchStock.findFirst({
      where: (bs, { and, eq }) => and(eq(bs.stockItemId, stockItemId), eq(bs.branchId, branchId)),
    });

    if (!existing) {
      throw new NotFoundException('Branch stock not found');
    }

    const updateData = pickDefinedFields(input, []);

    const [updated] = await this.db
      .update(branchStock)
      .set(updateData)
      .where(eq(branchStock.id, existing.id))
      .returning();

    if (!updated) {
      throw new BadRequestException('Failed to update branch stock');
    }

    // Get branch name
    const branchData = await this.db.query.branch.findFirst({
      where: (b, { eq }) => eq(b.id, branchId),
      columns: { name: true },
    });

    return {
      ...this.serializeBranchStock(updated),
      branchName: branchData?.name,
    };
  }

  // Autocomplete methods
  async getCategories(activeOrganizationId: string | null): Promise<string[]> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const results = await this.db
      .selectDistinct({ category: stockItem.category })
      .from(stockItem)
      .where(and(eq(stockItem.organizationId, organizationId), sql`${stockItem.category} IS NOT NULL`))
      .orderBy(stockItem.category);

    return results.map((r) => r.category!).filter(Boolean);
  }

  async getVendors(activeOrganizationId: string | null): Promise<string[]> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const results = await this.db
      .selectDistinct({ vendor: stockItem.vendor })
      .from(stockItem)
      .where(and(eq(stockItem.organizationId, organizationId), sql`${stockItem.vendor} IS NOT NULL`))
      .orderBy(stockItem.vendor);

    return results.map((r) => r.vendor!).filter(Boolean);
  }

  // Procedure stock methods (for treatment procedure integration)
  async assignStockToProcedure(
    organizationId: string,
    procedureId: string,
    items: Array<{ stockItemId: string; branchId: string; quantity: number }>
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const item of items) {
        // 1. Verify stock exists and belongs to org
        const stockItemData = await tx.query.stockItem.findFirst({
          where: (s, { and, eq }) =>
            and(eq(s.id, item.stockItemId), eq(s.organizationId, organizationId)),
        });

        if (!stockItemData) {
          throw new NotFoundException(`Stock item ${item.stockItemId} not found`);
        }

        // 2. Get branch stock with row lock
        const [branchStockData] = await tx
          .select()
          .from(branchStock)
          .where(
            and(eq(branchStock.stockItemId, item.stockItemId), eq(branchStock.branchId, item.branchId))
          )
          .for('update');

        if (!branchStockData) {
          throw new NotFoundException(
            `Stock for item ${item.stockItemId} not found in the specified branch`
          );
        }

        // 3. Check sufficient quantity
        if (branchStockData.quantity < item.quantity) {
          throw new BadRequestException(
            `Insufficient stock for item "${stockItemData.name}". Available: ${branchStockData.quantity}, Requested: ${item.quantity}`
          );
        }

        // 4. Deduct quantity
        await tx
          .update(branchStock)
          .set({ quantity: sql`${branchStock.quantity} - ${item.quantity}` })
          .where(eq(branchStock.id, branchStockData.id));

        // 5. Create procedure-stock link
        await tx.insert(procedureStockItem).values({
          procedureId,
          stockItemId: item.stockItemId,
          branchId: item.branchId,
          quantity: item.quantity,
        });
      }
    });
  }

  async removeStockFromProcedure(
    organizationId: string,
    procedureId: string,
    stockItemId: string
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // 1. Verify stock item belongs to org
      const stockItemData = await tx.query.stockItem.findFirst({
        where: (s, { and, eq }) =>
          and(eq(s.id, stockItemId), eq(s.organizationId, organizationId)),
      });

      if (!stockItemData) {
        throw new NotFoundException('Stock item not found');
      }

      // 2. Get the procedure-stock link
      const [link] = await tx
        .select()
        .from(procedureStockItem)
        .where(
          and(
            eq(procedureStockItem.procedureId, procedureId),
            eq(procedureStockItem.stockItemId, stockItemId)
          )
        );

      if (!link) {
        throw new NotFoundException('Stock item is not assigned to this procedure');
      }

      // 3. Add quantity back to branch stock
      await tx
        .update(branchStock)
        .set({ quantity: sql`${branchStock.quantity} + ${link.quantity}` })
        .where(
          and(eq(branchStock.stockItemId, stockItemId), eq(branchStock.branchId, link.branchId))
        );

      // 4. Delete the link
      await tx.delete(procedureStockItem).where(eq(procedureStockItem.id, link.id));
    });
  }

  async getProcedureStockItems(
    organizationId: string,
    procedureId: string
  ): Promise<Array<{ stockItem: StockItemResponse; branchId: string; branchName: string; quantity: number }>> {
    const items = await this.db
      .select({
        procedureStockItem: procedureStockItem,
        stockItem: stockItem,
        branchName: branch.name,
      })
      .from(procedureStockItem)
      .innerJoin(stockItem, eq(stockItem.id, procedureStockItem.stockItemId))
      .innerJoin(branch, eq(branch.id, procedureStockItem.branchId))
      .where(
        and(
          eq(procedureStockItem.procedureId, procedureId),
          eq(stockItem.organizationId, organizationId)
        )
      );

    return items.map((row) => ({
      stockItem: this.serializeStockItem(row.stockItem),
      branchId: row.procedureStockItem.branchId,
      branchName: row.branchName,
      quantity: row.procedureStockItem.quantity,
    }));
  }

  private serializeStockItem(item: typeof stockItem.$inferSelect): StockItemResponse {
    return {
      id: item.id,
      organizationId: item.organizationId,
      name: item.name,
      category: item.category,
      imageUrl: item.imageUrl,
      sku: item.sku,
      vendor: item.vendor,
      description: item.description,
      tags: item.tags,
      assetValue: item.assetValue,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  private serializeBranchStock(bs: typeof branchStock.$inferSelect): BranchStockResponse {
    return {
      id: bs.id,
      stockItemId: bs.stockItemId,
      branchId: bs.branchId,
      quantity: bs.quantity,
      status: bs.status,
      createdAt: bs.createdAt,
      updatedAt: bs.updatedAt,
    };
  }
}
