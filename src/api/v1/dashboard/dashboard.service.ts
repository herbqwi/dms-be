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
import { and, count, eq, inArray, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import { monetaryMapper } from '../../../db/schema/helpers';
import { toDecimalString } from '../../../lib/money';
import {
  branch,
  branchStock,
  dentist,
  invoice,
  member,
  payment,
  stockItem,
  toothTreatment,
  treatment,
  visit,
  visitStockItem,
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
            total: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)`
              .mapWith(monetaryMapper)
              .as('total'),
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
              ), 0), 0)::numeric(30,12)`
              .mapWith(monetaryMapper)
              .as('total'),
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
              inArray(visit.status, ['draft', 'scheduled', 'confirmed', 'in_progress', 'late'])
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
        title: treatment.name,
        count: count(),
      })
      .from(toothTreatment)
      .innerJoin(visit, eq(toothTreatment.visitId, visit.id))
      .innerJoin(treatment, eq(toothTreatment.treatmentId, treatment.id))
      .where(
        and(
          eq(toothTreatment.organizationId, organizationId),
          eq(visit.dentistId, dentistId)
        )
      )
      .groupBy(treatment.id, treatment.name)
      .orderBy(sql`count(*) DESC`)
      .limit(10);
    return {
      data: results.map((r) => ({
        title: r.title,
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
        COUNT(DISTINCT v.patient_id)::integer AS visitors,
        COUNT(DISTINCT v.patient_id) FILTER (
          WHERE EXISTS (
            SELECT 1 FROM visit v2
            WHERE v2.patient_id = v.patient_id
              AND v2.organization_id = ${organizationId}
              AND v2.dentist_id = ${dentistId}
              AND v2.created_at < d.dt::timestamp with time zone
          )
        )::integer AS returning
      FROM generate_series(
        ${startDate}::timestamp with time zone,
        ${subDays(now, 0)}::timestamp with time zone,
        '1 day'::interval
      ) d(dt)
      LEFT JOIN visit v
        ON DATE(COALESCE(v.scheduled_at, v.created_at)) = d.dt::date
        AND v.organization_id = ${organizationId}
        AND v.dentist_id = ${dentistId}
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

  async getCashFlow(
    organizationId: string,
    userId: string,
    period: CashFlowPeriod
  ): Promise<CashFlowResponse> {
    const currentDentist = await this.findDentistByUser(organizationId, userId);
    const dentistId = currentDentist?.id;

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

    const start = startDate instanceof Date ? startDate : new Date(startDate);
    const end = endDate instanceof Date ? endDate : new Date(endDate);
    const startIso = start.toISOString();
    const endIso = addDays(end, 1).toISOString();

    if (!dentistId) {
      const data: CashFlowResponse['data'] = periods.map((p) => ({
        periodStart: format(p.start, 'yyyy-MM-dd'),
        periodEnd: format(p.end, 'yyyy-MM-dd'),
        label: p.label,
        amount: '0',
        expense: '0',
      }));

      return {
        data,
        total: '0',
        totalExpense: '0',
      };
    }

    const paymentPeriodExpr =
      period === 'weekly'
        ? sql`DATE_TRUNC('week', ${payment.receivedAt} + INTERVAL '1 day') - INTERVAL '1 day'`
        : sql`DATE_TRUNC('month', ${payment.receivedAt})`;
    const visitDateExpr = sql`COALESCE(${visit.scheduledAt}, ${visit.createdAt})`;
    const expensePeriodExpr =
      period === 'weekly'
        ? sql`DATE_TRUNC('week', ${visitDateExpr} + INTERVAL '1 day') - INTERVAL '1 day'`
        : sql`DATE_TRUNC('month', ${visitDateExpr})`;

    const [paymentsByPeriod, expensesByPeriod] = await Promise.all([
      this.db
        .select({
          periodStart: sql<string>`${paymentPeriodExpr}`.as('period_start'),
          amount: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('amount'),
        })
        .from(payment)
        .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
        .innerJoin(visit, eq(invoice.visitId, visit.id))
        .where(
          and(
            eq(invoice.organizationId, organizationId),
            eq(visit.dentistId, dentistId),
            sql`${invoice.status} != 'cancelled'`,
            sql`${payment.receivedAt} >= ${startIso}::timestamptz`,
            sql`${payment.receivedAt} < ${endIso}::timestamptz`
          )
        )
        .groupBy(paymentPeriodExpr),
      this.db
        .select({
          periodStart: sql<string>`${expensePeriodExpr}`.as('period_start'),
          amount: sql<string>`COALESCE(SUM(${visitStockItem.quantity} * ${visitStockItem.unitPrice}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('amount'),
        })
        .from(visitStockItem)
        .innerJoin(visit, eq(visitStockItem.visitId, visit.id))
        .where(
          and(
            eq(visitStockItem.organizationId, organizationId),
            eq(visit.dentistId, dentistId),
            sql`COALESCE(${visit.scheduledAt}, ${visit.createdAt}) >= ${startIso}::timestamptz`,
            sql`COALESCE(${visit.scheduledAt}, ${visit.createdAt}) < ${endIso}::timestamptz`
          )
        )
        .groupBy(expensePeriodExpr),
    ]);

    const paymentMap = new Map(
      paymentsByPeriod.map((r) => [format(new Date(r.periodStart), 'yyyy-MM-dd'), Number(r.amount)])
    );
    const expenseMap = new Map(
      expensesByPeriod.map((r) => [format(new Date(r.periodStart), 'yyyy-MM-dd'), Number(r.amount)])
    );

    let total = 0;
    let totalExpense = 0;
    const data: CashFlowResponse['data'] = periods.map((p) => {
      const periodStartKey = format(p.start, 'yyyy-MM-dd');
      const amount = paymentMap.get(periodStartKey) ?? 0;
      const expenseAmount = expenseMap.get(periodStartKey) ?? 0;
      total += amount;
      totalExpense += expenseAmount;
      return {
        periodStart: periodStartKey,
        periodEnd: format(p.end, 'yyyy-MM-dd'),
        label: p.label,
        amount: toDecimalString(amount),
        expense: toDecimalString(expenseAmount),
      };
    });

    return { data, total: toDecimalString(total), totalExpense: toDecimalString(totalExpense) };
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
          totalAmount: sql<string>`COALESCE(SUM(${payment.amount}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('totalAmount'),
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
            ), 0), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('totalUnpaid'),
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
    userId: string
  ): Promise<DashboardInitResponse> {
    const currentDentist = await this.findDentistByUser(organizationId, userId);
    const dentistId = currentDentist?.id ?? null;

    const [stats, cashFlow, popularTreatments] = await Promise.all([
      this.getKpiStatsInternal(organizationId, dentistId),
      this.getCashFlow(organizationId, userId, 'weekly'),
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
