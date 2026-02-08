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
import { appointment, dentist, expense, invoice, payment, treatmentPlan } from '../../../db/schema';
import type {
  CashFlowPeriod,
  CashFlowResponse,
  KpiStatsResponse,
  PopularTreatmentsResponse,
  SalesStatsResponse,
  VisitorStatsResponse,
} from './dashboard.schema';

export class DashboardService {
  constructor(private db: Database) {}

  async getKpiStats(organizationId: string, userId: string): Promise<KpiStatsResponse> {
    const currentDentist = await this.db.query.dentist.findFirst({
      where: and(eq(dentist.organizationId, organizationId), eq(dentist.userId, userId)),
    });
    const dentistId = currentDentist?.id;
    let revenueResult = { total: 0, paymentsCount: 0 };
    let outstandingInvoicesResult = { total: 0, count: 0 };
    let activeTreatmentPlansCount = 0;

    if (dentistId) {
      const [[revenueStats], [invoiceStats], [activePlansResult]] = await Promise.all([
        this.db
          .select({
            total: sql<number>`COALESCE(SUM(${payment.amount}), 0)::integer`.as('total'),
            paymentsCount: count(),
          })
          .from(payment)
          .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
          .innerJoin(treatmentPlan, eq(invoice.treatmentPlanId, treatmentPlan.id))
          .where(
            and(
              eq(invoice.organizationId, organizationId),
              eq(treatmentPlan.dentistId, dentistId),
              sql`${invoice.status} != 'cancelled'`
            )
          ),
        this.db
          .select({
            count: count(),
            total:
              sql<number>`GREATEST(COALESCE(SUM(${invoice.totalAmount} - ${invoice.paidAmount}), 0), 0)::integer`.as(
                'total'
              ),
          })
          .from(invoice)
          .innerJoin(treatmentPlan, eq(invoice.treatmentPlanId, treatmentPlan.id))
          .where(
            and(
              eq(invoice.organizationId, organizationId),
              eq(treatmentPlan.dentistId, dentistId),
              inArray(invoice.status, ['pending', 'partial', 'overdue'])
            )
          ),
        this.db
          .select({ count: count() })
          .from(treatmentPlan)
          .where(
            and(
              eq(treatmentPlan.organizationId, organizationId),
              eq(treatmentPlan.dentistId, dentistId),
              inArray(treatmentPlan.status, ['pending', 'in_progress'])
            )
          ),
      ]);
      revenueResult = {
        total: Number(revenueStats?.total ?? 0),
        paymentsCount: revenueStats?.paymentsCount ?? 0,
      };
      outstandingInvoicesResult = {
        total: Number(invoiceStats?.total ?? 0),
        count: invoiceStats?.count ?? 0,
      };
      activeTreatmentPlansCount = activePlansResult?.count ?? 0;
    }
    return {
      revenue: revenueResult,
      outstandingInvoices: outstandingInvoicesResult,
      activeTreatmentPlans: {
        count: activeTreatmentPlansCount,
      },
    };
  }

  async getPopularTreatments(
    organizationId: string,
    userId: string
  ): Promise<PopularTreatmentsResponse> {
    const currentDentist = await this.db.query.dentist.findFirst({
      where: and(eq(dentist.organizationId, organizationId), eq(dentist.userId, userId)),
    });
    const dentistId = currentDentist?.id;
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
    const currentDentist = await this.db.query.dentist.findFirst({
      where: and(eq(dentist.organizationId, organizationId), eq(dentist.userId, userId)),
    });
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
      return { data: [], total: 0, totalExpense: 0 };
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
          amount: sql<number>`COALESCE(SUM(${payment.amount}), 0)::integer`.as('amount'),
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
          amount: sql<number>`COALESCE(SUM(${expense.totalAmount}), 0)::integer`.as('amount'),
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
        amount,
        expense: expenseAmount,
      };
    });

    return { data, total, totalExpense };
  }

  async getSalesStats(organizationId: string, userId: string): Promise<SalesStatsResponse> {
    const currentDentist = await this.db.query.dentist.findFirst({
      where: and(eq(dentist.organizationId, organizationId), eq(dentist.userId, userId)),
    });
    const dentistId = currentDentist?.id;

    const now = new Date();

    if (!dentistId) {
      return {
        totalSales: 0,
        totalPayments: 0,
        totalUnpaid: 0,
        period: {
          start: 'all-time',
          end: format(now, 'yyyy-MM-dd'),
        },
      };
    }

    const [[salesResult], [unpaidResult]] = await Promise.all([
      this.db
        .select({
          totalAmount: sql<number>`COALESCE(SUM(${payment.amount}), 0)::integer`.as('totalAmount'),
          paymentCount: count(),
        })
        .from(payment)
        .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
        .innerJoin(treatmentPlan, eq(invoice.treatmentPlanId, treatmentPlan.id))
        .where(
          and(
            eq(treatmentPlan.organizationId, organizationId),
            eq(treatmentPlan.dentistId, dentistId),
            sql`${invoice.status} != 'cancelled'`
          )
        ),
      this.db
        .select({
          totalUnpaid:
            sql<number>`GREATEST(COALESCE(SUM(${invoice.totalAmount} - ${invoice.paidAmount}), 0), 0)::integer`.as(
              'totalUnpaid'
            ),
        })
        .from(invoice)
        .innerJoin(treatmentPlan, eq(invoice.treatmentPlanId, treatmentPlan.id))
        .where(
          and(
            eq(invoice.organizationId, organizationId),
            eq(treatmentPlan.dentistId, dentistId),
            inArray(invoice.status, ['pending', 'partial', 'overdue'])
          )
        ),
    ]);

    return {
      totalSales: Number(salesResult?.totalAmount ?? 0),
      totalPayments: salesResult?.paymentCount ?? 0,
      totalUnpaid: Number(unpaidResult?.totalUnpaid ?? 0),
      period: {
        start: 'all-time',
        end: format(now, 'yyyy-MM-dd'),
      },
    };
  }
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
