import { and, asc, count, desc, eq, ilike, or, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  branch,
  branchStock,
  expense,
  expenseItem,
  procedureStockItem,
  stockItem,
} from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import { checkStockItemAccess, ensureOrganizationAccess } from './stock.helpers';
import {
  computeStockStatus,
  type AddBranchStockInput,
  type BranchStockResponse,
  type BulkRestockInput,
  type BulkRestockResponse,
  type CreateStockItemInput,
  type StockItemQueryFilters,
  type StockItemResponse,
  type StockStatus,
  type UpdateBranchStockInput,
  type UpdateStockItemInput,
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
              lowStockThreshold: bs.lowStockThreshold,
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
  ): Promise<PaginatedResponse<StockItemResponse & { quantity?: number; status?: StockStatus }>> {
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

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const sortFieldMap = {
      createdAt: stockItem.createdAt,
      name: stockItem.name,
      category: stockItem.category,
      sku: stockItem.sku,
      vendor: stockItem.vendor,
      quantity: sql`quantity`,
      assetValue: stockItem.assetValue,
    } as const;

    // If filtering by branch only (not status), use inner join
    if (query.branchId && !query.status) {
      const baseQuery = this.db
        .select({
          stockItem: stockItem,
          quantity: branchStock.quantity,
          lowStockThreshold: branchStock.lowStockThreshold,
        })
        .from(stockItem)
        .innerJoin(branchStock, eq(branchStock.stockItemId, stockItem.id))
        .where(and(whereClause, eq(branchStock.branchId, query.branchId)));

      const branchSortFieldMap = {
        ...sortFieldMap,
        quantity: branchStock.quantity,
      };
      const orderByField = branchSortFieldMap[sortBy];

      const [items, totalResult] = await Promise.all([
        baseQuery.orderBy(sortDir(orderByField)).limit(limit).offset(offset),
        this.db
          .select({ count: count() })
          .from(stockItem)
          .innerJoin(branchStock, eq(branchStock.stockItemId, stockItem.id))
          .where(and(whereClause, eq(branchStock.branchId, query.branchId))),
      ]);

      const serializedItems = items.map((row) => ({
        ...this.serializeStockItem(row.stockItem),
        quantity: row.quantity,
        status: computeStockStatus(row.quantity, row.lowStockThreshold),
      }));

      return createPaginatedResponse(serializedItems, totalResult[0]?.count ?? 0, page, limit);
    }

    // If filtering by status (with or without branch), use aggregation with LEFT JOIN
    // This ensures items without any branch_stock are treated as out_of_stock
    if (query.status) {
      const baseQuery = this.db
        .select({
          stockItem: stockItem,
          minQuantity: sql<number>`COALESCE(MIN(${branchStock.quantity}), 0)::integer`.as(
            'min_quantity'
          ),
          minThreshold: sql<number>`COALESCE(MIN(${branchStock.lowStockThreshold}), 5)::integer`.as(
            'min_threshold'
          ),
          hasBranchStock: sql<boolean>`COUNT(${branchStock.id}) > 0`.as('has_branch_stock'),
          totalQuantity: sql<number>`COALESCE(SUM(${branchStock.quantity}), 0)::integer`.as(
            'total_quantity'
          ),
        })
        .from(stockItem)
        .leftJoin(
          branchStock,
          query.branchId
            ? and(
                eq(branchStock.stockItemId, stockItem.id),
                eq(branchStock.branchId, query.branchId)
              )
            : eq(branchStock.stockItemId, stockItem.id)
        )
        .where(whereClause)
        .groupBy(stockItem.id);

      // Build having clause based on status
      let havingClause;
      if (query.status === 'out_of_stock') {
        // Out of stock: no branch stock OR min quantity = 0
        havingClause = sql`COUNT(${branchStock.id}) = 0 OR MIN(${branchStock.quantity}) = 0`;
      } else if (query.status === 'low_stock') {
        // Low stock: has branch stock AND min quantity > 0 AND min quantity <= threshold
        havingClause = sql`COUNT(${branchStock.id}) > 0 AND MIN(${branchStock.quantity}) > 0 AND MIN(${branchStock.quantity}) <= MIN(${branchStock.lowStockThreshold})`;
      } else if (query.status === 'in_stock') {
        // In stock: has branch stock AND min quantity > threshold
        havingClause = sql`COUNT(${branchStock.id}) > 0 AND MIN(${branchStock.quantity}) > MIN(${branchStock.lowStockThreshold})`;
      }

      const statusSortFieldMap = {
        createdAt: stockItem.createdAt,
        name: stockItem.name,
        category: stockItem.category,
        sku: stockItem.sku,
        vendor: stockItem.vendor,
        quantity: sql`min_quantity`,
        assetValue: stockItem.assetValue,
      } as const;
      const statusOrderByField = statusSortFieldMap[sortBy];

      const [items, totalResult] = await Promise.all([
        baseQuery
          .having(havingClause)
          .orderBy(sortDir(statusOrderByField))
          .limit(limit)
          .offset(offset),
        this.db.select({ count: sql<number>`count(*)::integer` }).from(
          this.db
            .select({ id: stockItem.id })
            .from(stockItem)
            .leftJoin(
              branchStock,
              query.branchId
                ? and(
                    eq(branchStock.stockItemId, stockItem.id),
                    eq(branchStock.branchId, query.branchId)
                  )
                : eq(branchStock.stockItemId, stockItem.id)
            )
            .where(whereClause)
            .groupBy(stockItem.id)
            .having(havingClause)
            .as('filtered_items')
        ),
      ]);

      const serializedItems = items.map((row) => ({
        ...this.serializeStockItem(row.stockItem),
        quantity: Number(row.minQuantity),
        totalQuantity: Number(row.totalQuantity),
        status: computeStockStatus(Number(row.minQuantity), Number(row.minThreshold)),
      }));

      return createPaginatedResponse(serializedItems, totalResult[0]?.count ?? 0, page, limit);
    }

    // Default query without branch filter - aggregate quantities and compute worst status
    const defaultSortFieldMap = {
      createdAt: stockItem.createdAt,
      name: stockItem.name,
      category: stockItem.category,
      sku: stockItem.sku,
      vendor: stockItem.vendor,
      quantity: sql`total_quantity`,
      assetValue: stockItem.assetValue,
    } as const;
    const defaultOrderByField = defaultSortFieldMap[sortBy];

    const [items, totalResult] = await Promise.all([
      this.db
        .select({
          stockItem: stockItem,
          totalQuantity: sql<number>`COALESCE(${sum(branchStock.quantity)}, 0)::integer`.as(
            'total_quantity'
          ),
          minQuantity: sql<number>`COALESCE(MIN(${branchStock.quantity}), 0)::integer`.as(
            'min_quantity'
          ),
          minThreshold: sql<number>`COALESCE(MIN(${branchStock.lowStockThreshold}), 5)::integer`.as(
            'min_threshold'
          ),
        })
        .from(stockItem)
        .leftJoin(branchStock, eq(branchStock.stockItemId, stockItem.id))
        .where(whereClause)
        .groupBy(stockItem.id)
        .orderBy(sortDir(defaultOrderByField))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: count() }).from(stockItem).where(whereClause),
    ]);

    const serializedItems = items.map((row) => ({
      ...this.serializeStockItem(row.stockItem),
      totalQuantity: Number(row.totalQuantity),
      status: computeStockStatus(Number(row.minQuantity), Number(row.minThreshold)),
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
        lowStockThreshold: input.lowStockThreshold,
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

    const updateData = pickDefinedFields(input, ['quantity', 'lowStockThreshold']);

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

  async bulkRestock(
    activeOrganizationId: string | null,
    input: BulkRestockInput
  ): Promise<BulkRestockResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const stockItemIds = input.items.map((item) => item.stockItemId);
    const stockItems = await this.db.query.stockItem.findMany({
      where: (s, { and, inArray: inArr }) =>
        and(inArr(s.id, stockItemIds), eq(s.organizationId, organizationId)),
    });

    if (stockItems.length !== stockItemIds.length) {
      throw new BadRequestException(
        'One or more stock items not found or do not belong to this organization'
      );
    }

    const stockItemMap = new Map(stockItems.map((item) => [item.id, item]));

    let updatedCount = 0;
    let expenseId: string | undefined;

    await this.db.transaction(async (tx) => {
      for (const item of input.items) {
        const existing = await tx.query.branchStock.findFirst({
          where: (bs, { and: andWhere, eq: eqWhere }) =>
            andWhere(
              eqWhere(bs.stockItemId, item.stockItemId),
              eqWhere(bs.branchId, input.branchId)
            ),
        });

        if (existing) {
          await tx
            .update(branchStock)
            .set({
              quantity: sql`${branchStock.quantity} + ${item.quantity}`,
            })
            .where(eq(branchStock.id, existing.id));
        } else {
          await tx.insert(branchStock).values({
            stockItemId: item.stockItemId,
            branchId: input.branchId,
            quantity: item.quantity,
          });
        }

        updatedCount++;
      }

      if (input.recordExpense) {
        let totalAmount = 0;
        const expenseItems: Array<{
          stockItemId: string;
          quantity: number;
          unitPrice: number;
          totalPrice: number;
        }> = [];

        for (const item of input.items) {
          const stockItemData = stockItemMap.get(item.stockItemId);
          const unitPrice = stockItemData?.assetValue ?? 0;
          const totalPrice = unitPrice * item.quantity;
          totalAmount += totalPrice;

          expenseItems.push({
            stockItemId: item.stockItemId,
            quantity: item.quantity,
            unitPrice,
            totalPrice,
          });
        }

        const [newExpense] = await tx
          .insert(expense)
          .values({
            organizationId,
            branchId: input.branchId,
            category: 'stock_purchase',
            totalAmount,
            notes: input.notes || null,
          })
          .returning();

        if (newExpense) {
          expenseId = newExpense.id;

          for (const expItem of expenseItems) {
            await tx.insert(expenseItem).values({
              expenseId: newExpense.id,
              stockItemId: expItem.stockItemId,
              quantity: expItem.quantity,
              unitPrice: expItem.unitPrice,
              totalPrice: expItem.totalPrice,
            });
          }
        }
      }
    });

    return {
      success: true,
      updatedCount,
      branchId: input.branchId,
      expenseId,
    };
  }

  // Autocomplete methods
  async getCategories(activeOrganizationId: string | null): Promise<string[]> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const results = await this.db
      .selectDistinct({ category: stockItem.category })
      .from(stockItem)
      .where(
        and(eq(stockItem.organizationId, organizationId), sql`${stockItem.category} IS NOT NULL`)
      )
      .orderBy(stockItem.category);

    return results.map((r) => r.category!).filter(Boolean);
  }

  async getVendors(activeOrganizationId: string | null): Promise<string[]> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const results = await this.db
      .selectDistinct({ vendor: stockItem.vendor })
      .from(stockItem)
      .where(
        and(eq(stockItem.organizationId, organizationId), sql`${stockItem.vendor} IS NOT NULL`)
      )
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
            and(
              eq(branchStock.stockItemId, item.stockItemId),
              eq(branchStock.branchId, item.branchId)
            )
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
        where: (s, { and, eq }) => and(eq(s.id, stockItemId), eq(s.organizationId, organizationId)),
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

      // 3. Get branch stock with row lock and add quantity back
      const [branchStockData] = await tx
        .select()
        .from(branchStock)
        .where(
          and(eq(branchStock.stockItemId, stockItemId), eq(branchStock.branchId, link.branchId))
        )
        .for('update');

      if (!branchStockData) {
        throw new NotFoundException('Branch stock not found - cannot restore quantity');
      }

      await tx
        .update(branchStock)
        .set({ quantity: sql`${branchStock.quantity} + ${link.quantity}` })
        .where(eq(branchStock.id, branchStockData.id));

      // 4. Delete the link
      await tx.delete(procedureStockItem).where(eq(procedureStockItem.id, link.id));
    });
  }

  async getProcedureStockItems(
    organizationId: string,
    procedureId: string
  ): Promise<
    Array<{ stockItem: StockItemResponse; branchId: string; branchName: string; quantity: number }>
  > {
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
      lowStockThreshold: bs.lowStockThreshold,
      status: computeStockStatus(bs.quantity, bs.lowStockThreshold),
      createdAt: bs.createdAt,
      updatedAt: bs.updatedAt,
    };
  }
}
