import type { SQL, SQLWrapper } from 'drizzle-orm';
import { and, asc, count, desc, eq, sql, sum } from 'drizzle-orm';

import type { Database } from '../../../db';
import { branch, branchStock, expense, expenseItem, stockItem } from '../../../db/schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import { buildSimpleConditions, compileFilteredQuery } from '../../../lib/filters';
import { toDecimalString } from '../../../lib/money';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import { pickDefinedFields } from '../../../lib/schema-helpers';
import {
  checkStockItemAccess,
  ensureOrganizationAccess,
  STOCK_FILTER_REGISTRY,
} from './stock.helpers';
import {
  type AddBranchStockInput,
  type BranchStockResponse,
  type BulkRestockInput,
  type BulkRestockResponse,
  type CreateStockItemInput,
  computeStockStatus,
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
          assetValue: input.assetValue ?? '0',
          lowStockThreshold: input.lowStockThreshold ?? 5,
        })
        .returning();

      if (!newStockItem) {
        throw new BadRequestException('Failed to create stock item');
      }

      let branchStocks: BranchStockResponse[] = [];
      if (input.branchStocks && input.branchStocks.length > 0) {
        const insertedBranchStocks = await tx
          .insert(branchStock)
          .values(
            input.branchStocks.map((bs) => ({
              stockItemId: newStockItem.id,
              branchId: bs.branchId,
              quantity: bs.quantity,
            }))
          )
          .returning();

        branchStocks = insertedBranchStocks.map((bs) =>
          this.serializeBranchStock(bs, newStockItem.lowStockThreshold)
        );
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

    const legacyConditions = buildSimpleConditions(STOCK_FILTER_REGISTRY, {
      category: query.category,
      vendor: query.vendor,
    });

    const { where: whereClause, orderBy: _orderBy } = compileFilteredQuery(
      STOCK_FILTER_REGISTRY,
      {
        search: query.search,
        filter: query.filter,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      [eq(stockItem.organizationId, organizationId), ...legacyConditions]
    );

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortBy = query.sortBy ?? 'createdAt';

    const sortFieldMap: Record<string, SQLWrapper> = {
      createdAt: stockItem.createdAt,
      name: stockItem.name,
      category: stockItem.category,
      sku: stockItem.sku,
      vendor: stockItem.vendor,
      quantity: sql`quantity`,
      assetValue: stockItem.assetValue,
    };

    if (query.branchId && !query.status) {
      const baseQuery = this.db
        .select({
          stockItem: stockItem,
          quantity: sql<number>`COALESCE(${branchStock.quantity}, 0)::integer`.as('quantity'),
        })
        .from(stockItem)
        .leftJoin(
          branchStock,
          and(eq(branchStock.stockItemId, stockItem.id), eq(branchStock.branchId, query.branchId))
        )
        .where(whereClause);

      const branchSortFieldMap: Record<string, SQLWrapper> = {
        ...sortFieldMap,
        quantity: sql`quantity`,
      };
      const orderByField = branchSortFieldMap[sortBy] ?? stockItem.createdAt;

      const [items, totalResult] = await Promise.all([
        baseQuery.orderBy(sortDir(orderByField)).limit(limit).offset(offset),
        this.db.select({ count: count() }).from(stockItem).where(whereClause),
      ]);

      const serializedItems = items.map((row) => ({
        ...this.serializeStockItem(row.stockItem),
        quantity: Number(row.quantity),
        status: computeStockStatus(Number(row.quantity), row.stockItem.lowStockThreshold),
      }));

      return createPaginatedResponse(serializedItems, totalResult[0]?.count ?? 0, page, limit);
    }

    if (query.status) {
      const baseQuery = this.db
        .select({
          stockItem: stockItem,
          minQuantity: sql<number>`COALESCE(MIN(${branchStock.quantity}), 0)::integer`.as(
            'min_quantity'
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

      let havingClause: SQL | undefined;
      if (query.status === 'out_of_stock') {
        havingClause = sql`COUNT(${branchStock.id}) = 0 OR MIN(${branchStock.quantity}) = 0`;
      } else if (query.status === 'low_stock') {
        havingClause = sql`COUNT(${branchStock.id}) > 0 AND MIN(${branchStock.quantity}) > 0 AND MIN(${branchStock.quantity}) <= ${stockItem.lowStockThreshold}`;
      } else if (query.status === 'in_stock') {
        havingClause = sql`COUNT(${branchStock.id}) > 0 AND MIN(${branchStock.quantity}) > ${stockItem.lowStockThreshold}`;
      }

      const statusSortFieldMap: Record<string, SQLWrapper> = {
        createdAt: stockItem.createdAt,
        name: stockItem.name,
        category: stockItem.category,
        sku: stockItem.sku,
        vendor: stockItem.vendor,
        quantity: sql`min_quantity`,
        assetValue: stockItem.assetValue,
      };
      const statusOrderByField = statusSortFieldMap[sortBy] ?? stockItem.createdAt;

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
        status: computeStockStatus(Number(row.minQuantity), row.stockItem.lowStockThreshold),
      }));

      return createPaginatedResponse(serializedItems, totalResult[0]?.count ?? 0, page, limit);
    }

    const defaultSortFieldMap: Record<string, SQLWrapper> = {
      createdAt: stockItem.createdAt,
      name: stockItem.name,
      category: stockItem.category,
      sku: stockItem.sku,
      vendor: stockItem.vendor,
      quantity: sql`total_quantity`,
      assetValue: stockItem.assetValue,
    };
    const defaultOrderByField = defaultSortFieldMap[sortBy] ?? stockItem.createdAt;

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
      status: computeStockStatus(Number(row.minQuantity), row.stockItem.lowStockThreshold),
    }));

    return createPaginatedResponse(serializedItems, totalResult[0]?.count ?? 0, page, limit);
  }

  async getStockItem(
    activeOrganizationId: string | null,
    stockItemId: string
  ): Promise<StockItemResponse> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    const rows = await this.db
      .select({
        stockItem: stockItem,
        branchStock: branchStock,
        branchName: branch.name,
        totalQuantity: sql<number>`COALESCE(SUM(${branchStock.quantity}) OVER (), 0)::integer`.as(
          'total_quantity'
        ),
      })
      .from(stockItem)
      .leftJoin(branchStock, eq(branchStock.stockItemId, stockItem.id))
      .leftJoin(branch, eq(branch.id, branchStock.branchId))
      .where(eq(stockItem.id, stockItemId));

    if (rows.length === 0) {
      throw new NotFoundException('Stock item not found');
    }

    const item = rows[0]?.stockItem;
    const totalQuantity = Number(rows[0]?.totalQuantity);

    const branchStocks = rows
      .filter((row) => row.branchStock !== null)
      .map((row) => ({
        ...this.serializeBranchStock(row.branchStock!, item.lowStockThreshold),
        branchName: row.branchName ?? undefined,
      }));

    return {
      ...this.serializeStockItem(item),
      branchStocks,
      totalQuantity,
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

    return this.getStockItem(activeOrganizationId, stockItemId);
  }

  async deleteStockItem(activeOrganizationId: string | null, stockItemId: string): Promise<void> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    await this.db.delete(stockItem).where(eq(stockItem.id, stockItemId));
  }

  async getBranchStocks(
    activeOrganizationId: string | null,
    stockItemId: string
  ): Promise<BranchStockResponse[]> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    const stocks = await this.db
      .select({
        branchStock: branchStock,
        branchName: branch.name,
        lowStockThreshold: stockItem.lowStockThreshold,
      })
      .from(branchStock)
      .innerJoin(branch, eq(branch.id, branchStock.branchId))
      .innerJoin(stockItem, eq(stockItem.id, branchStock.stockItemId))
      .where(eq(branchStock.stockItemId, stockItemId));

    return stocks.map((row) => ({
      ...this.serializeBranchStock(row.branchStock, row.lowStockThreshold),
      branchName: row.branchName,
    }));
  }

  async addBranchStock(
    activeOrganizationId: string | null,
    stockItemId: string,
    input: AddBranchStockInput
  ): Promise<BranchStockResponse> {
    await checkStockItemAccess(this.db, stockItemId, activeOrganizationId);

    const [checkResult] = await this.db
      .select({
        lowStockThreshold: stockItem.lowStockThreshold,
        existingBranchStockId: sql<string | null>`(
          SELECT id FROM ${branchStock}
          WHERE ${branchStock.stockItemId} = ${stockItemId}
            AND ${branchStock.branchId} = ${input.branchId}
          LIMIT 1
        )`.as('existing_bs_id'),
      })
      .from(stockItem)
      .where(eq(stockItem.id, stockItemId))
      .limit(1);

    if (!checkResult) {
      throw new NotFoundException('Stock item not found');
    }

    if (checkResult.existingBranchStockId) {
      throw new BadRequestException('Stock already exists for this branch');
    }

    const [newBranchStock] = await this.db
      .insert(branchStock)
      .values({
        stockItemId,
        branchId: input.branchId,
        quantity: input.quantity,
      })
      .returning();

    if (!newBranchStock) {
      throw new BadRequestException('Failed to add branch stock');
    }

    const branchData = await this.db.query.branch.findFirst({
      where: (b, { eq }) => eq(b.id, input.branchId),
      columns: { name: true },
    });

    return {
      ...this.serializeBranchStock(newBranchStock, checkResult.lowStockThreshold),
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

    const [existingRow] = await this.db
      .select({
        branchStockId: branchStock.id,
        lowStockThreshold: stockItem.lowStockThreshold,
        branchName: branch.name,
      })
      .from(branchStock)
      .innerJoin(stockItem, eq(stockItem.id, branchStock.stockItemId))
      .innerJoin(branch, eq(branch.id, branchStock.branchId))
      .where(and(eq(branchStock.stockItemId, stockItemId), eq(branchStock.branchId, branchId)))
      .limit(1);

    if (!existingRow) {
      throw new NotFoundException('Branch stock not found');
    }

    const updateData = pickDefinedFields(input, ['quantity']);

    const [updated] = await this.db
      .update(branchStock)
      .set(updateData)
      .where(eq(branchStock.id, existingRow.branchStockId))
      .returning();

    if (!updated) {
      throw new BadRequestException('Failed to update branch stock');
    }

    return {
      ...this.serializeBranchStock(updated, existingRow.lowStockThreshold),
      branchName: existingRow.branchName,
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
      await tx
        .insert(branchStock)
        .values(
          input.items.map((item) => ({
            stockItemId: item.stockItemId,
            branchId: input.branchId,
            quantity: item.quantity,
          }))
        )
        .onConflictDoUpdate({
          target: [branchStock.stockItemId, branchStock.branchId],
          set: { quantity: sql`${branchStock.quantity} + excluded.quantity` },
        });

      updatedCount = input.items.length;

      if (input.recordExpense) {
        const expenseItems = input.items.map((item) => {
          const stockItemData = stockItemMap.get(item.stockItemId);
          const unitPrice = stockItemData?.assetValue ?? '0';
          const totalPrice = toDecimalString(parseFloat(unitPrice) * item.quantity);
          return {
            stockItemId: item.stockItemId,
            quantity: item.quantity,
            unitPrice,
            totalPrice,
          };
        });

        const totalAmount = String(
          expenseItems.reduce((sum, item) => sum + parseFloat(item.totalPrice), 0)
        );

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
          await tx.insert(expenseItem).values(
            expenseItems.map((expItem) => ({
              expenseId: newExpense.id,
              stockItemId: expItem.stockItemId,
              quantity: expItem.quantity,
              unitPrice: expItem.unitPrice,
              totalPrice: expItem.totalPrice,
            }))
          );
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

  async getCategories(activeOrganizationId: string | null): Promise<string[]> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const results = await this.db
      .selectDistinct({ category: stockItem.category })
      .from(stockItem)
      .where(
        and(eq(stockItem.organizationId, organizationId), sql`${stockItem.category} IS NOT NULL`)
      )
      .orderBy(stockItem.category);

    return results.map((r) => r.category!);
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

    return results.map((r) => r.vendor!);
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
      lowStockThreshold: item.lowStockThreshold,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  private serializeBranchStock(
    bs: typeof branchStock.$inferSelect,
    lowStockThreshold: number
  ): BranchStockResponse {
    return {
      id: bs.id,
      stockItemId: bs.stockItemId,
      branchId: bs.branchId,
      quantity: bs.quantity,
      status: computeStockStatus(bs.quantity, lowStockThreshold),
      createdAt: bs.createdAt,
      updatedAt: bs.updatedAt,
    };
  }
}
