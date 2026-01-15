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

import { SYSTEM_ROLES, type SystemRole } from '../../../config/constants';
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

  private shouldSeeClinicWideStats(userRole: string): boolean {
    const role = userRole as SystemRole;
    return (
      role === SYSTEM_ROLES.OWNER ||
      role === SYSTEM_ROLES.ADMIN ||
      role === SYSTEM_ROLES.RECEPTIONIST
    );
  }

  async getKpiStats(
    organizationId: string,
    userId: string,
    userRole: string
  ): Promise<KpiStatsResponse> {
    const isClinicWide = this.shouldSeeClinicWideStats(userRole);
    let dentistId: string | undefined;
    if (!isClinicWide) {
      const currentDentist = await this.db.query.dentist.findFirst({
        where: and(eq(dentist.organizationId, organizationId), eq(dentist.userId, userId)),
      });
      dentistId = currentDentist?.id;
    }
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
    if (isClinicWide) {
      const [invoiceStats] = await this.db
        .select({
          count: count(),
          total: sql<number>`COALESCE(SUM(${invoice.totalAmount} - ${invoice.paidAmount}), 0)::integer`.as(
            'total'
          ),
        })
        .from(invoice)
        .where(
          and(
            eq(invoice.organizationId, organizationId),
            inArray(invoice.status, ['pending', 'partial', 'overdue'])
          )
        );
      outstandingInvoicesResult = {
        total: Number(invoiceStats?.total ?? 0),
        count: invoiceStats?.count ?? 0,
      };
    } else if (dentistId) {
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
            total: sql<number>`COALESCE(SUM(${invoice.totalAmount} - ${invoice.paidAmount}), 0)::integer`.as(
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
    if (isClinicWide) {
      const [result] = await this.db
        .select({ count: count() })
        .from(treatmentPlan)
        .where(
          and(
            eq(treatmentPlan.organizationId, organizationId),
            sql`${treatmentPlan.status} IN ('pending', 'in_progress')`
          )
        );
      activeTreatmentPlansCount = result?.count ?? 0;
    } else if (dentistId) {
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
    userId: string,
    userRole: string
  ): Promise<PopularTreatmentsResponse> {
    const isClinicWide = this.shouldSeeClinicWideStats(userRole);
    let dentistId: string | undefined;
    if (!isClinicWide) {
      const currentDentist = await this.db.query.dentist.findFirst({
        where: and(eq(dentist.organizationId, organizationId), eq(dentist.userId, userId)),
      });
      dentistId = currentDentist?.id;
      if (!dentistId) {
        return { data: [] };
      }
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
          ...(isClinicWide ? [] : [eq(appointment.dentistId, dentistId!)]),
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
    userRole: string,
    days: number
  ): Promise<VisitorStatsResponse> {
    const isClinicWide = this.shouldSeeClinicWideStats(userRole);
    let dentistId: string | undefined;
    if (!isClinicWide) {
      const currentDentist = await this.db.query.dentist.findFirst({
        where: and(eq(dentist.organizationId, organizationId), eq(dentist.userId, userId)),
      });
      dentistId = currentDentist?.id;

      if (!dentistId) {
        return { data: [] };
      }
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
          ...(isClinicWide ? [] : [eq(appointment.dentistId, dentistId!)]),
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
          ...(isClinicWide ? [] : [eq(appointment.dentistId, dentistId!)]),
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

  async getSalesStats(
    organizationId: string,
    userId: string,
    userRole: string
  ): Promise<SalesStatsResponse> {
    const isClinicWide = this.shouldSeeClinicWideStats(userRole);
    let dentistId: string | undefined;
    if (!isClinicWide) {
      const currentDentist = await this.db.query.dentist.findFirst({
        where: and(eq(dentist.organizationId, organizationId), eq(dentist.userId, userId)),
      });
      dentistId = currentDentist?.id;
    }

    const now = new Date();
    const currentMonthStart = startOfMonth(now);
    const currentMonthEnd = endOfMonth(now);

    if (!isClinicWide && !dentistId) {
      return {
        totalSales: 0,
        totalPayments: 0,
        totalUnpaid: 0,
        period: {
          start: format(currentMonthStart, 'yyyy-MM-dd'),
          end: format(currentMonthEnd, 'yyyy-MM-dd'),
        },
      };
    }

    let totalSales = 0;
    let totalPayments = 0;
    let totalUnpaid = 0;
    if (isClinicWide) {
      const [paymentsThisMonth] = await this.db
        .select({
          totalAmount: sql<number>`COALESCE(SUM(${payment.amount}), 0)::integer`.as('totalAmount'),
          paymentCount: count(),
        })
        .from(payment)
        .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
        .where(
          and(
            eq(invoice.organizationId, organizationId),
            gte(payment.receivedAt, currentMonthStart),
            lt(payment.receivedAt, addDays(currentMonthEnd, 1))
          )
        );
      totalSales = Number(paymentsThisMonth?.totalAmount ?? 0);
      totalPayments = paymentsThisMonth?.paymentCount ?? 0;
      const [unpaidStats] = await this.db
        .select({
          totalUnpaid:
            sql<number>`COALESCE(SUM(${invoice.totalAmount} - ${invoice.paidAmount}), 0)::integer`.as(
              'totalUnpaid'
            ),
        })
        .from(invoice)
        .where(
          and(
            eq(invoice.organizationId, organizationId),
            inArray(invoice.status, ['pending', 'partial', 'overdue'])
          )
        );
      totalUnpaid = Number(unpaidStats?.totalUnpaid ?? 0);
    } else {
      const treatmentPlanIds = await this.db
        .select({ id: treatmentPlan.id })
        .from(treatmentPlan)
        .where(
          and(
            eq(treatmentPlan.organizationId, organizationId),
            eq(treatmentPlan.dentistId, dentistId!)
          )
        );
      const planIds = treatmentPlanIds.map((p) => p.id);

      if (planIds.length === 0) {
        return {
          totalSales: 0,
          totalPayments: 0,
          totalUnpaid: 0,
          period: {
            start: format(currentMonthStart, 'yyyy-MM-dd'),
            end: format(currentMonthEnd, 'yyyy-MM-dd'),
          },
        };
      }

      const dentistInvoiceIds = await this.db
        .select({ id: invoice.id })
        .from(invoice)
        .where(
          and(eq(invoice.organizationId, organizationId), inArray(invoice.treatmentPlanId, planIds))
        );
      const invoiceIds = dentistInvoiceIds.map((i) => i.id);

      if (invoiceIds.length > 0) {
        const [paymentsThisMonth] = await this.db
          .select({
            totalAmount: sql<number>`COALESCE(SUM(${payment.amount}), 0)::integer`.as(
              'totalAmount'
            ),
            paymentCount: count(),
          })
          .from(payment)
          .where(
            and(
              inArray(payment.invoiceId, invoiceIds),
              gte(payment.receivedAt, currentMonthStart),
              lt(payment.receivedAt, addDays(currentMonthEnd, 1))
            )
          );

        totalSales = Number(paymentsThisMonth?.totalAmount ?? 0);
        totalPayments = paymentsThisMonth?.paymentCount ?? 0;
      }
      const [unpaidStats] = await this.db
        .select({
          totalUnpaid:
            sql<number>`COALESCE(SUM(${invoice.totalAmount} - ${invoice.paidAmount}), 0)::integer`.as(
              'totalUnpaid'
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
      totalUnpaid = Number(unpaidStats?.totalUnpaid ?? 0);
    }

    return {
      totalSales,
      totalPayments,
      totalUnpaid,
      period: {
        start: format(currentMonthStart, 'yyyy-MM-dd'),
        end: format(currentMonthEnd, 'yyyy-MM-dd'),
      },
    };
  }
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
