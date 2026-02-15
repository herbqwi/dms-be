import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import { branch, expense, expenseItem, stockItem } from '../../../db/schema';
import { monetaryMapper } from '../../../db/schema/helpers';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import { buildSimpleConditions, compileFilteredQuery } from '../../../lib/filters';
import { toDecimalString } from '../../../lib/money';
import {
  calculateOffset,
  createPaginatedResponse,
  type PaginatedResponse,
} from '../../../lib/pagination';
import {
  checkExpenseAccess,
  EXPENSE_FILTER_REGISTRY,
  ensureOrganizationAccess,
} from './expenses.helpers';
import type { CreateExpenseInput, ExpenseQuery, ExpenseResponse } from './expenses.schema';

export class ExpensesService {
  constructor(private db: Database) {}

  async getExpenses(
    activeOrganizationId: string | null,
    page: number,
    limit: number,
    query: ExpenseQuery
  ): Promise<PaginatedResponse<ExpenseResponse>> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const offset = calculateOffset(page, limit);

    const legacyConditions = buildSimpleConditions(EXPENSE_FILTER_REGISTRY, {
      category: query.category,
      branchId: query.branchId,
    });

    const dateConditions: ReturnType<typeof eq>[] = [];
    if (query.startDate) {
      dateConditions.push(gte(expense.createdAt, new Date(query.startDate)));
    }
    if (query.endDate) {
      const endDate = new Date(query.endDate);
      endDate.setDate(endDate.getDate() + 1);
      dateConditions.push(lt(expense.createdAt, endDate));
    }

    const { where: whereClause, orderBy } = compileFilteredQuery(
      EXPENSE_FILTER_REGISTRY,
      {
        search: query.search,
        filter: query.filter,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
      },
      [eq(expense.organizationId, organizationId), ...legacyConditions, ...dateConditions]
    );

    const [expenses, countResult] = await Promise.all([
      this.db
        .select({
          expense: expense,
          branchName: branch.name,
        })
        .from(expense)
        .leftJoin(branch, eq(expense.branchId, branch.id))
        .where(whereClause)
        .orderBy(...(orderBy.length > 0 ? orderBy : [desc(expense.createdAt)]))
        .limit(limit)
        .offset(offset),
      this.db.select({ count: sql<number>`count(*)::integer` }).from(expense).where(whereClause),
    ]);

    const expenseIds = expenses.map((row) => row.expense.id);

    const allItems =
      expenseIds.length > 0
        ? await this.db
            .select({
              expenseItem: expenseItem,
              stockItemName: stockItem.name,
            })
            .from(expenseItem)
            .leftJoin(stockItem, eq(expenseItem.stockItemId, stockItem.id))
            .where(inArray(expenseItem.expenseId, expenseIds))
        : [];

    const itemsByExpenseId = new Map<string, typeof allItems>();
    for (const row of allItems) {
      const existing = itemsByExpenseId.get(row.expenseItem.expenseId) ?? [];
      existing.push(row);
      itemsByExpenseId.set(row.expenseItem.expenseId, existing);
    }

    const serializedExpenses = expenses.map((row) => {
      const items = (itemsByExpenseId.get(row.expense.id) ?? []).map((itemRow) => ({
        id: itemRow.expenseItem.id,
        expenseId: itemRow.expenseItem.expenseId,
        stockItemId: itemRow.expenseItem.stockItemId,
        stockItemName: itemRow.stockItemName ?? undefined,
        quantity: itemRow.expenseItem.quantity,
        unitPrice: itemRow.expenseItem.unitPrice,
        totalPrice: itemRow.expenseItem.totalPrice,
        createdAt: itemRow.expenseItem.createdAt,
        updatedAt: itemRow.expenseItem.updatedAt,
      }));

      return {
        ...this.serializeExpense(row.expense, row.branchName),
        items,
      };
    });

    return createPaginatedResponse(serializedExpenses, countResult[0]?.count ?? 0, page, limit);
  }

  async getExpense(
    activeOrganizationId: string | null,
    expenseId: string
  ): Promise<ExpenseResponse> {
    await checkExpenseAccess(this.db, expenseId, activeOrganizationId);

    const expenseData = await this.db.query.expense.findFirst({
      where: eq(expense.id, expenseId),
      with: {
        branch: {
          columns: { name: true },
        },
        items: {
          with: {
            stockItem: {
              columns: { name: true },
            },
          },
        },
      },
    });

    if (!expenseData) {
      throw new NotFoundException('Expense not found');
    }

    const items = expenseData.items.map((item) => ({
      id: item.id,
      expenseId: item.expenseId,
      stockItemId: item.stockItemId,
      stockItemName: item.stockItem?.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    }));

    return {
      ...this.serializeExpense(expenseData, expenseData.branch?.name),
      items,
    };
  }

  async createExpense(
    activeOrganizationId: string | null,
    input: CreateExpenseInput
  ): Promise<ExpenseResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    return await this.db.transaction(async (tx) => {
      const [newExpense] = await tx
        .insert(expense)
        .values({
          organizationId,
          branchId: input.branchId || null,
          category: input.category,
          totalAmount: input.totalAmount,
          notes: input.notes || null,
        })
        .returning();

      if (!newExpense) {
        throw new BadRequestException('Failed to create expense');
      }

      let items: Array<{
        id: string;
        expenseId: string;
        stockItemId: string;
        stockItemName: string | undefined;
        quantity: number;
        unitPrice: string;
        totalPrice: string;
        createdAt: Date;
        updatedAt: Date;
      }> = [];
      if (input.items && input.items.length > 0) {
        const insertedItems = await tx
          .insert(expenseItem)
          .values(
            input.items.map((item) => ({
              expenseId: newExpense.id,
              stockItemId: item.stockItemId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalPrice: toDecimalString(item.quantity * parseFloat(item.unitPrice)),
            }))
          )
          .returning();

        const stockItemIds = [...new Set(insertedItems.map((i) => i.stockItemId))];
        const stockNames =
          stockItemIds.length > 0
            ? await tx
                .select({ id: stockItem.id, name: stockItem.name })
                .from(stockItem)
                .where(inArray(stockItem.id, stockItemIds))
            : [];
        const stockNameMap = new Map(stockNames.map((s) => [s.id, s.name]));

        items = insertedItems.map((newItem) => ({
          id: newItem.id,
          expenseId: newItem.expenseId,
          stockItemId: newItem.stockItemId,
          stockItemName: stockNameMap.get(newItem.stockItemId),
          quantity: newItem.quantity,
          unitPrice: newItem.unitPrice,
          totalPrice: newItem.totalPrice,
          createdAt: newItem.createdAt,
          updatedAt: newItem.updatedAt,
        }));
      }

      let branchName: string | undefined;
      if (input.branchId) {
        const branchData = await tx.query.branch.findFirst({
          where: eq(branch.id, input.branchId),
          columns: { name: true },
        });
        branchName = branchData?.name;
      }

      return {
        ...this.serializeExpense(newExpense, branchName),
        items,
      };
    });
  }

  async deleteExpense(activeOrganizationId: string | null, expenseId: string): Promise<void> {
    await checkExpenseAccess(this.db, expenseId, activeOrganizationId);
    await this.db.delete(expense).where(eq(expense.id, expenseId));
  }

  async getTotalExpenses(organizationId: string, startDate: Date, endDate: Date): Promise<string> {
    const [result] = await this.db
      .select({
        total: sql<string>`COALESCE(SUM(${expense.totalAmount}), 0)::numeric(30,12)`
          .mapWith(monetaryMapper)
          .as('total'),
      })
      .from(expense)
      .where(
        and(
          eq(expense.organizationId, organizationId),
          gte(expense.createdAt, startDate),
          lt(expense.createdAt, endDate)
        )
      );

    return result?.total ?? '0';
  }

  private serializeExpense(
    exp: typeof expense.$inferSelect,
    branchName?: string | null
  ): ExpenseResponse {
    return {
      id: exp.id,
      organizationId: exp.organizationId,
      branchId: exp.branchId,
      branchName: branchName ?? undefined,
      category: exp.category,
      totalAmount: exp.totalAmount,
      notes: exp.notes,
      createdAt: exp.createdAt,
      updatedAt: exp.updatedAt,
    };
  }
}
