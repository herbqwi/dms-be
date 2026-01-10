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
import { appointment, dentist, invoice, patient, payment, treatmentPlan } from '../../../db/schema';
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
    const now = new Date();
    const thisWeekStart = startOfWeek(now, { weekStartsOn: 0 });
    const lastWeekStart = subWeeks(thisWeekStart, 1);
    const [newPatientsThisWeek] = await this.db
      .select({ count: count() })
      .from(patient)
      .where(
        and(eq(patient.organizationId, organizationId), gte(patient.createdAt, thisWeekStart))
      );
    const [newPatientsLastWeek] = await this.db
      .select({ count: count() })
      .from(patient)
      .where(
        and(
          eq(patient.organizationId, organizationId),
          gte(patient.createdAt, lastWeekStart),
          lt(patient.createdAt, thisWeekStart)
        )
      );
    const thisWeekCount = newPatientsThisWeek?.count ?? 0;
    const lastWeekCount = newPatientsLastWeek?.count ?? 0;
    const patientChange = thisWeekCount - lastWeekCount;
    const patientChangePercent =
      lastWeekCount > 0
        ? Math.round((patientChange / lastWeekCount) * 100)
        : thisWeekCount > 0
          ? 100
          : 0;
    let outstandingInvoicesResult = { total: 0, count: 0 };
    if (dentistId) {
      const treatmentPlanIds = await this.db
        .select({ id: treatmentPlan.id })
        .from(treatmentPlan)
        .where(
          and(
            eq(treatmentPlan.organizationId, organizationId),
            eq(treatmentPlan.dentistId, dentistId)
          )
        );
      const planIds = treatmentPlanIds.map((p) => p.id);
      if (planIds.length > 0) {
        const [invoiceStats] = await this.db
          .select({
            count: count(),
            total: sql<number>`COALESCE(SUM(${invoice.totalAmount} - ${invoice.paidAmount}), 0)`.as(
              'total'
            ),
          })
          .from(invoice)
          .where(
            and(
              eq(invoice.organizationId, organizationId),
              inArray(invoice.treatmentPlanId, planIds),
              inArray(invoice.status, ['pending', 'partial', 'overdue'])
            )
          );
        outstandingInvoicesResult = {
          total: Number(invoiceStats?.total ?? 0),
          count: invoiceStats?.count ?? 0,
        };
      }
    }
    let activeTreatmentPlansCount = 0;
    if (dentistId) {
      const [result] = await this.db
        .select({ count: count() })
        .from(treatmentPlan)
        .where(
          and(
            eq(treatmentPlan.organizationId, organizationId),
            eq(treatmentPlan.dentistId, dentistId),
            sql`${treatmentPlan.status} IN ('pending', 'in_progress')`
          )
        );
      activeTreatmentPlansCount = result?.count ?? 0;
    }
    return {
      newPatients: {
        count: thisWeekCount,
        change: patientChange,
        changePercent: patientChangePercent,
      },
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
    const endDate = startOfDay(now);

    const appointmentsInRange = await this.db
      .select({
        patientId: appointment.patientId,
        startTime: appointment.startTime,
      })
      .from(appointment)
      .where(
        and(
          eq(appointment.organizationId, organizationId),
          eq(appointment.dentistId, dentistId),
          gte(appointment.startTime, startDate),
          lt(appointment.startTime, subDays(endDate, -1))
        )
      );

    const appointmentsBeforeRange = await this.db
      .select({
        patientId: appointment.patientId,
      })
      .from(appointment)
      .where(
        and(
          eq(appointment.organizationId, organizationId),
          eq(appointment.dentistId, dentistId),
          lt(appointment.startTime, startDate)
        )
      );

    const patientsBeforeRange = new Set(appointmentsBeforeRange.map((a) => a.patientId));
    const patientsByDate = new Map<string, Set<string>>();

    const dateKeys: string[] = [];
    for (let i = 0; i < days; i++) {
      const date = subDays(now, days - 1 - i);
      dateKeys.push(format(date, 'yyyy-MM-dd'));
    }

    for (const dateKey of dateKeys) {
      patientsByDate.set(dateKey, new Set());
    }

    for (const apt of appointmentsInRange) {
      const dateKey = format(apt.startTime, 'yyyy-MM-dd');
      patientsByDate.get(dateKey)?.add(apt.patientId);
    }

    const result: VisitorStatsResponse['data'] = [];
    const patientsSeenBefore = new Set(patientsBeforeRange);

    for (const dateKey of dateKeys) {
      const patientsToday = patientsByDate.get(dateKey) ?? new Set();
      const visitors = patientsToday.size;

      let returning = 0;
      for (const patientId of patientsToday) {
        if (patientsSeenBefore.has(patientId)) {
          returning++;
        }
      }

      result.push({
        date: dateKey,
        visitors,
        returning,
      });

      for (const patientId of patientsToday) {
        patientsSeenBefore.add(patientId);
      }
    }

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
      return { data: [], total: 0 };
    }

    const payments = await this.db
      .select({
        amount: payment.amount,
        receivedAt: payment.receivedAt,
      })
      .from(payment)
      .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
      .where(
        and(
          eq(invoice.organizationId, organizationId),
          gte(payment.receivedAt, startDate),
          lt(payment.receivedAt, addDays(endDate, 1))
        )
      );

    const data: CashFlowResponse['data'] = periods.map((p) => {
      const periodPayments = payments.filter(
        (pay) => pay.receivedAt >= p.start && pay.receivedAt <= p.end
      );
      const amount = periodPayments.reduce((sum, pay) => sum + pay.amount, 0);
      return {
        periodStart: format(p.start, 'yyyy-MM-dd'),
        periodEnd: format(p.end, 'yyyy-MM-dd'),
        label: p.label,
        amount,
      };
    });

    const total = data.reduce((sum, d) => sum + d.amount, 0);

    return { data, total };
  }

  async getSalesStats(organizationId: string): Promise<SalesStatsResponse> {
    const now = new Date();

    // Current month period
    const currentMonthStart = startOfMonth(now);
    const currentMonthEnd = endOfMonth(now);

    // Previous month period
    const previousMonthStart = startOfMonth(subMonths(now, 1));
    const previousMonthEnd = endOfMonth(subMonths(now, 1));

    // Get current month stats
    const [currentStats] = await this.db
      .select({
        totalRevenue: sql<number>`COALESCE(SUM(${invoice.totalAmount}), 0)`.as('totalRevenue'),
        totalPaid: sql<number>`COALESCE(SUM(${invoice.paidAmount}), 0)`.as('totalPaid'),
        invoiceCount: count(),
      })
      .from(invoice)
      .where(
        and(
          eq(invoice.organizationId, organizationId),
          gte(invoice.createdAt, currentMonthStart),
          lt(invoice.createdAt, addDays(currentMonthEnd, 1)),
          inArray(invoice.status, ['paid', 'partial', 'pending'])
        )
      );

    // Get previous month stats
    const [previousStats] = await this.db
      .select({
        totalRevenue: sql<number>`COALESCE(SUM(${invoice.totalAmount}), 0)`.as('totalRevenue'),
        totalPaid: sql<number>`COALESCE(SUM(${invoice.paidAmount}), 0)`.as('totalPaid'),
        invoiceCount: count(),
      })
      .from(invoice)
      .where(
        and(
          eq(invoice.organizationId, organizationId),
          gte(invoice.createdAt, previousMonthStart),
          lt(invoice.createdAt, addDays(previousMonthEnd, 1)),
          inArray(invoice.status, ['paid', 'partial', 'pending'])
        )
      );

    const currentRevenue = Number(currentStats?.totalRevenue ?? 0);
    const previousRevenue = Number(previousStats?.totalRevenue ?? 0);
    const revenueChange = currentRevenue - previousRevenue;

    const currentProfit = Number(currentStats?.totalPaid ?? 0);
    const previousProfit = Number(previousStats?.totalPaid ?? 0);
    const profitChange = currentProfit - previousProfit;

    const currentTransactions = currentStats?.invoiceCount ?? 0;
    const previousTransactions = previousStats?.invoiceCount ?? 0;
    const transactionsChange = currentTransactions - previousTransactions;

    const currentAvgOrder =
      currentTransactions > 0 ? Math.round(currentRevenue / currentTransactions) : 0;
    const previousAvgOrder =
      previousTransactions > 0 ? Math.round(previousRevenue / previousTransactions) : 0;
    const avgOrderChange = currentAvgOrder - previousAvgOrder;

    return {
      revenue: {
        current: currentRevenue,
        previous: previousRevenue,
        change: revenueChange,
        changePercent: calculateChangePercent(currentRevenue, previousRevenue),
      },
      profit: {
        current: currentProfit,
        previous: previousProfit,
        change: profitChange,
        changePercent: calculateChangePercent(currentProfit, previousProfit),
      },
      transactions: {
        current: currentTransactions,
        previous: previousTransactions,
        change: transactionsChange,
        changePercent: calculateChangePercent(currentTransactions, previousTransactions),
      },
      averageOrderValue: {
        current: currentAvgOrder,
        previous: previousAvgOrder,
        change: avgOrderChange,
        changePercent: calculateChangePercent(currentAvgOrder, previousAvgOrder),
      },
      period: {
        current: {
          start: format(currentMonthStart, 'yyyy-MM-dd'),
          end: format(currentMonthEnd, 'yyyy-MM-dd'),
        },
        previous: {
          start: format(previousMonthStart, 'yyyy-MM-dd'),
          end: format(previousMonthEnd, 'yyyy-MM-dd'),
        },
      },
    };
  }
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function calculateChangePercent(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 100);
}
