import {
  endOfMonth,
  endOfWeek,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns';
import { and, count, eq, gte, inArray, isNotNull, lt, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  appointment,
  branch,
  branchStock,
  dentist,
  expense,
  invoice,
  member,
  payment,
  stockItem,
  visit,
} from '../../../db/schema';
import type {
  CashFlowPeriod,
  CashFlowResponse,
  DashboardInitResponse,
  KpiStatsResponse,
  PopularTreatmentsResponse,
  SalesStatsResponse,
  StockOverviewResponse,
  VisitorStatsResponse,
} from './dashboard.schema';

export class DashboardService {
  constructor(private db: Database) {}

  private async findDentistByUser(organizationId: string, userId: string) {
    const [result] = await this.db
      .select({ id: dentist.id })
      .from(dentist)
      .innerJoin(member, eq(dentist.memberId, member.id))
      .where(and(eq(member.organizationId, organizationId), eq(member.userId, userId)))
      .limit(1);
    return result ?? null;
  }

  async getKpiStats(organizationId: string, userId: string): Promise<KpiStatsResponse> {
    const currentDentist = await this.findDentistByUser(organizationId, userId);
    return this.getKpiStatsInternal(organizationId, currentDentist?.id ?? null);
  }

  async getKpiStatsInternal(
    organizationId: string,
    dentistId: string | null
  ): Promise<KpiStatsResponse> {
    let revenueResult = { total: '0', paymentsCount: 0 };
    let outstandingInvoicesResult = { total: '0', count: 0 };
    let activeVisitsCount = 0;

    if (dentistId) {
      const [[revenueStats], [invoiceStats], [activeVisitsResult]] = await Promise.all([
        this.db
          .select({
            total: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)`.as('total'),
            paymentsCount: count(),
          })
          .from(payment)
          .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
          .innerJoin(visit, eq(invoice.visitId, visit.id))
          .where(
            and(
              eq(invoice.organizationId, organizationId),
              eq(visit.dentistId, dentistId),
              sql`${invoice.status} != 'cancelled'`
            )
          ),
        this.db
          .select({
            count: count(),
            total: sql<string>`GREATEST(COALESCE(SUM(
                ${invoice.totalAmount} - COALESCE((SELECT SUM(p.amount) FROM payment p WHERE p.invoice_id = ${invoice.id}), 0)
              ), 0), 0)::numeric(30,12)`.as('total'),
          })
          .from(invoice)
          .innerJoin(visit, eq(invoice.visitId, visit.id))
          .where(
            and(
              eq(invoice.organizationId, organizationId),
              eq(visit.dentistId, dentistId),
              inArray(invoice.status, ['pending', 'partial', 'overdue'])
            )
          ),
        this.db
          .select({ count: count() })
          .from(visit)
          .where(
            and(
              eq(visit.organizationId, organizationId),
              eq(visit.dentistId, dentistId),
              inArray(visit.status, ['draft', 'scheduled', 'in_progress'])
            )
          ),
      ]);
      revenueResult = {
        total: revenueStats?.total ?? '0',
        paymentsCount: revenueStats?.paymentsCount ?? 0,
      };
      outstandingInvoicesResult = {
        total: invoiceStats?.total ?? '0',
        count: invoiceStats?.count ?? 0,
      };
      activeVisitsCount = activeVisitsResult?.count ?? 0;
    }
    return {
      revenue: revenueResult,
      outstandingInvoices: outstandingInvoicesResult,
      activeVisits: {
        count: activeVisitsCount,
      },
    };
  }

  async getPopularTreatments(
    organizationId: string,
    userId: string
  ): Promise<PopularTreatmentsResponse> {
    const currentDentist = await this.findDentistByUser(organizationId, userId);
    return this.getPopularTreatmentsInternal(organizationId, currentDentist?.id ?? null);
  }

  async getPopularTreatmentsInternal(
    organizationId: string,
    dentistId: string | null
  ): Promise<PopularTreatmentsResponse> {
    if (!dentistId) {
      return { data: [] };
    }
    const results = await this.db
      .select({
        title: appointment.title,
        count: count(),
      })
      .from(appointment)
      .where(
        and(
          eq(appointment.organizationId, organizationId),
          eq(appointment.dentistId, dentistId),
          isNotNull(appointment.title),
          sql`${appointment.title} != ''`
        )
      )
      .groupBy(appointment.title)
      .orderBy(sql`count(*) DESC`)
      .limit(10);
    return {
      data: results.map((r) => ({
        title: r.title ?? '',
        count: r.count,
      })),
    };
  }

  async getVisitorStats(
    organizationId: string,
    userId: string,
    days: number
  ): Promise<VisitorStatsResponse> {
    const currentDentist = await this.findDentistByUser(organizationId, userId);
    const dentistId = currentDentist?.id;

    if (!dentistId) {
      return { data: [] };
    }

    const now = new Date();
    const startDate = startOfDay(subDays(now, days - 1));

    const rows = await this.db.execute<{
      date: string;
      visitors: string;
      returning: string;
    }>(sql`
      SELECT
        d.dt::date::text AS date,
        COUNT(DISTINCT a.patient_id)::integer AS visitors,
        COUNT(DISTINCT a.patient_id) FILTER (
          WHERE EXISTS (
            SELECT 1 FROM appointment a2
            WHERE a2.patient_id = a.patient_id
              AND a2.organization_id = ${organizationId}
              AND a2.dentist_id = ${dentistId}
              AND a2.start_time < d.dt::timestamp with time zone
          )
        )::integer AS returning
      FROM generate_series(
        ${startDate}::timestamp with time zone,
        ${subDays(now, 0)}::timestamp with time zone,
        '1 day'::interval
      ) d(dt)
      LEFT JOIN appointment a
        ON DATE(a.start_time) = d.dt::date
        AND a.organization_id = ${organizationId}
        AND a.dentist_id = ${dentistId}
      GROUP BY d.dt
      ORDER BY d.dt
    `);

    const result: VisitorStatsResponse['data'] = rows.map((r) => ({
      date: r.date,
      visitors: Number(r.visitors),
      returning: Number(r.returning),
    }));

    return { data: result };
  }

  async getCashFlow(organizationId: string, period: CashFlowPeriod): Promise<CashFlowResponse> {
    const periodsCount = 12;
    const now = new Date();
    const periods: { start: Date; end: Date; label: string }[] = [];

    if (period === 'weekly') {
      for (let i = periodsCount - 1; i >= 0; i--) {
        const weekStart = startOfWeek(subWeeks(now, i), { weekStartsOn: 0 });
        const weekEnd = endOfWeek(subWeeks(now, i), { weekStartsOn: 0 });
        periods.push({
          start: weekStart,
          end: weekEnd,
          label: format(weekStart, 'MMM d'),
        });
      }
    } else {
      for (let i = periodsCount - 1; i >= 0; i--) {
        const monthStart = startOfMonth(subMonths(now, i));
        const monthEnd = endOfMonth(subMonths(now, i));
        periods.push({
          start: monthStart,
          end: monthEnd,
          label: format(monthStart, 'MMM yyyy'),
        });
      }
    }

    const startDate = periods[0]?.start;
    const endDate = periods[periods.length - 1]?.end;
    if (!startDate || !endDate) {
      return { data: [], total: '0', totalExpense: '0' };
    }

    const paymentTrunc =
      period === 'weekly'
        ? sql`DATE_TRUNC('week', ${payment.receivedAt} + INTERVAL '1 day') - INTERVAL '1 day'`
        : sql`DATE_TRUNC('month', ${payment.receivedAt})`;
    const paymentTruncGroup =
      period === 'weekly'
        ? sql`DATE_TRUNC('week', ${payment.receivedAt} + INTERVAL '1 day') - INTERVAL '1 day'`
        : sql`DATE_TRUNC('month', ${payment.receivedAt})`;
    const expenseTrunc =
      period === 'weekly'
        ? sql`DATE_TRUNC('week', ${expense.createdAt} + INTERVAL '1 day') - INTERVAL '1 day'`
        : sql`DATE_TRUNC('month', ${expense.createdAt})`;
    const expenseTruncGroup =
      period === 'weekly'
        ? sql`DATE_TRUNC('week', ${expense.createdAt} + INTERVAL '1 day') - INTERVAL '1 day'`
        : sql`DATE_TRUNC('month', ${expense.createdAt})`;

    const [paymentsByPeriod, expensesByPeriod] = await Promise.all([
      this.db
        .select({
          periodStart: sql<string>`${paymentTrunc}`.as('period_start'),
          amount: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)`.as('amount'),
        })
        .from(payment)
        .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
        .where(
          and(
            eq(invoice.organizationId, organizationId),
            sql`${invoice.status} != 'cancelled'`,
            gte(payment.receivedAt, startDate),
            lt(payment.receivedAt, addDays(endDate, 1))
          )
        )
        .groupBy(paymentTruncGroup),
      this.db
        .select({
          periodStart: sql<string>`${expenseTrunc}`.as('period_start'),
          amount: sql<string>`COALESCE(SUM(${expense.totalAmount}), 0)::numeric(30,12)`.as(
            'amount'
          ),
        })
        .from(expense)
        .where(
          and(
            eq(expense.organizationId, organizationId),
            gte(expense.createdAt, startDate),
            lt(expense.createdAt, addDays(endDate, 1))
          )
        )
        .groupBy(expenseTruncGroup),
    ]);

    const paymentMap = new Map(
      paymentsByPeriod.map((r) => [new Date(r.periodStart).getTime(), Number(r.amount)])
    );
    const expenseMap = new Map(
      expensesByPeriod.map((r) => [new Date(r.periodStart).getTime(), Number(r.amount)])
    );

    let total = 0;
    let totalExpense = 0;
    const data: CashFlowResponse['data'] = periods.map((p) => {
      const key =
        period === 'weekly'
          ? startOfWeek(p.start, { weekStartsOn: 0 }).getTime()
          : startOfMonth(p.start).getTime();
      const amount = paymentMap.get(key) ?? 0;
      const expenseAmount = expenseMap.get(key) ?? 0;
      total += amount;
      totalExpense += expenseAmount;
      return {
        periodStart: format(p.start, 'yyyy-MM-dd'),
        periodEnd: format(p.end, 'yyyy-MM-dd'),
        label: p.label,
        amount: String(amount),
        expense: String(expenseAmount),
      };
    });

    return { data, total: String(total), totalExpense: String(totalExpense) };
  }

  async getSalesStats(organizationId: string, userId: string): Promise<SalesStatsResponse> {
    const currentDentist = await this.findDentistByUser(organizationId, userId);
    const dentistId = currentDentist?.id;

    const now = new Date();

    if (!dentistId) {
      return {
        totalSales: '0',
        totalPayments: 0,
        totalUnpaid: '0',
        period: {
          start: 'all-time',
          end: format(now, 'yyyy-MM-dd'),
        },
      };
    }

    const [[salesResult], [unpaidResult]] = await Promise.all([
      this.db
        .select({
          totalAmount: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)`.as(
            'totalAmount'
          ),
          paymentCount: count(),
        })
        .from(payment)
        .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
        .innerJoin(visit, eq(invoice.visitId, visit.id))
        .where(
          and(
            eq(visit.organizationId, organizationId),
            eq(visit.dentistId, dentistId),
            sql`${invoice.status} != 'cancelled'`
          )
        ),
      this.db
        .select({
          totalUnpaid: sql<string>`GREATEST(COALESCE(SUM(
              ${invoice.totalAmount} - COALESCE((SELECT SUM(p.amount) FROM payment p WHERE p.invoice_id = ${invoice.id}), 0)
            ), 0), 0)::numeric(30,12)`.as('totalUnpaid'),
        })
        .from(invoice)
        .innerJoin(visit, eq(invoice.visitId, visit.id))
        .where(
          and(
            eq(invoice.organizationId, organizationId),
            eq(visit.dentistId, dentistId),
            inArray(invoice.status, ['pending', 'partial', 'overdue'])
          )
        ),
    ]);

    return {
      totalSales: salesResult?.totalAmount ?? '0',
      totalPayments: salesResult?.paymentCount ?? 0,
      totalUnpaid: unpaidResult?.totalUnpaid ?? '0',
      period: {
        start: 'all-time',
        end: format(now, 'yyyy-MM-dd'),
      },
    };
  }

  async getStockOverview(organizationId: string): Promise<StockOverviewResponse> {
    const [allBranchStock, branches] = await Promise.all([
      this.db
        .select({
          stockItemId: stockItem.id,
          stockItemName: stockItem.name,
          assetValue: stockItem.assetValue,
          lowStockThreshold: stockItem.lowStockThreshold,
          branchId: branch.id,
          branchName: branch.name,
          quantity: branchStock.quantity,
        })
        .from(branchStock)
        .innerJoin(stockItem, eq(branchStock.stockItemId, stockItem.id))
        .innerJoin(branch, eq(branchStock.branchId, branch.id))
        .where(eq(stockItem.organizationId, organizationId)),
      this.db
        .select({
          id: branch.id,
          name: branch.name,
          code: branch.code,
          address: branch.address,
        })
        .from(branch)
        .where(eq(branch.organizationId, organizationId)),
    ]);

    let total = 0;
    let available = 0;
    let lowStock = 0;
    let outOfStock = 0;
    const criticalItems: StockOverviewResponse['criticalItems'] = [];

    for (const row of allBranchStock) {
      total++;
      if (row.quantity <= 0) {
        outOfStock++;
        criticalItems.push({
          stockItemId: row.stockItemId,
          stockItemName: row.stockItemName,
          branchId: row.branchId,
          branchName: row.branchName,
          quantity: row.quantity,
          assetValue: row.assetValue,
          status: 'out_of_stock',
        });
      } else if (row.quantity <= row.lowStockThreshold) {
        lowStock++;
        criticalItems.push({
          stockItemId: row.stockItemId,
          stockItemName: row.stockItemName,
          branchId: row.branchId,
          branchName: row.branchName,
          quantity: row.quantity,
          assetValue: row.assetValue,
          status: 'low_stock',
        });
      } else {
        available++;
      }
    }

    return {
      counts: { total, available, lowStock, outOfStock },
      criticalItems,
      branches,
    };
  }

  async getDashboardInit(
    organizationId: string,
    dentistId: string | null
  ): Promise<DashboardInitResponse> {
    const [stats, cashFlow, popularTreatments] = await Promise.all([
      this.getKpiStatsInternal(organizationId, dentistId),
      this.getCashFlow(organizationId, 'weekly'),
      this.getPopularTreatmentsInternal(organizationId, dentistId),
    ]);
    return { stats, cashFlow, popularTreatments };
  }
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
