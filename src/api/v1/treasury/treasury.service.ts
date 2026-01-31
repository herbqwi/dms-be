import { endOfMonth, format, startOfMonth } from 'date-fns';
import { and, asc, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import {
  dentist,
  expense,
  invoice,
  patient,
  payment,
  paymentDistribution,
  user,
} from '../../../db/schema';
import type {
  DentistEarning,
  RecentTransaction,
  TreasuryBalanceResponse,
  TreasuryQuery,
  TreasurySummaryResponse,
} from './treasury.schema';

export class TreasuryService {
  constructor(private db: Database) {}

  async getBalance(
    organizationId: string,
    query?: TreasuryQuery
  ): Promise<TreasuryBalanceResponse> {
    const now = new Date();
    const periodStart = query?.startDate ? new Date(query.startDate) : startOfMonth(now);
    const periodEnd = query?.endDate ? new Date(query.endDate) : endOfMonth(now);
    const periodEndPlusOne = addDays(periodEnd, 1);

    const [revenueResult, expensesResult] = await Promise.all([
      this.db
        .select({
          totalRevenue: sql<number>`COALESCE(SUM(${paymentDistribution.amount}), 0)::integer`.as(
            'total_revenue'
          ),
          clinicRevenue:
            sql<number>`COALESCE(SUM(${paymentDistribution.clinicShare}), 0)::integer`.as(
              'clinic_revenue'
            ),
          dentistPayouts:
            sql<number>`COALESCE(SUM(${paymentDistribution.dentistShare}), 0)::integer`.as(
              'dentist_payouts'
            ),
        })
        .from(paymentDistribution)
        .innerJoin(payment, eq(paymentDistribution.paymentId, payment.id))
        .where(
          and(
            eq(payment.organizationId, organizationId),
            gte(payment.receivedAt, periodStart),
            lt(payment.receivedAt, periodEndPlusOne)
          )
        ),
      this.db
        .select({
          totalExpenses: sql<number>`COALESCE(SUM(${expense.totalAmount}), 0)::integer`.as(
            'total_expenses'
          ),
        })
        .from(expense)
        .where(
          and(
            eq(expense.organizationId, organizationId),
            gte(expense.createdAt, periodStart),
            lt(expense.createdAt, periodEndPlusOne)
          )
        ),
    ]);

    const totalRevenue = Number(revenueResult[0]?.totalRevenue ?? 0);
    const clinicRevenue = Number(revenueResult[0]?.clinicRevenue ?? 0);
    const dentistPayouts = Number(revenueResult[0]?.dentistPayouts ?? 0);
    const totalExpenses = Number(expensesResult[0]?.totalExpenses ?? 0);
    const netClinicRevenue = clinicRevenue - totalExpenses;

    return {
      totalRevenue,
      clinicRevenue,
      dentistPayouts,
      totalExpenses,
      netClinicRevenue,
      period: {
        start: format(periodStart, 'yyyy-MM-dd'),
        end: format(periodEnd, 'yyyy-MM-dd'),
      },
    };
  }

  async getSummary(
    organizationId: string,
    query?: TreasuryQuery
  ): Promise<TreasurySummaryResponse> {
    const now = new Date();
    const periodStart = query?.startDate ? new Date(query.startDate) : startOfMonth(now);
    const periodEnd = query?.endDate ? new Date(query.endDate) : endOfMonth(now);

    const [totals, dentistEarnings, transactions] = await Promise.all([
      this.getTotals(organizationId, periodStart, periodEnd),
      this.getDentistEarnings(
        organizationId,
        periodStart,
        periodEnd,
        query?.dentistSortBy,
        query?.dentistSortOrder
      ),
      this.getRecentTransactions(
        organizationId,
        10,
        periodStart,
        periodEnd,
        query?.transactionSortBy,
        query?.transactionSortOrder
      ),
    ]);

    return {
      totalRevenue: totals.totalRevenue,
      clinicRevenue: totals.clinicRevenue,
      dentistPayouts: totals.dentistPayouts,
      totalExpenses: totals.totalExpenses,
      netClinicRevenue: totals.netClinicRevenue,
      byDentist: dentistEarnings,
      recentTransactions: transactions,
    };
  }

  private async getTotals(
    organizationId: string,
    periodStart: Date,
    periodEnd: Date
  ): Promise<{
    totalRevenue: number;
    clinicRevenue: number;
    dentistPayouts: number;
    totalExpenses: number;
    netClinicRevenue: number;
  }> {
    const periodEndPlusOne = addDays(periodEnd, 1);

    const [revenueResult, expensesResult] = await Promise.all([
      this.db
        .select({
          totalRevenue: sql<number>`COALESCE(SUM(${paymentDistribution.amount}), 0)::integer`.as(
            'total_revenue'
          ),
          clinicRevenue:
            sql<number>`COALESCE(SUM(${paymentDistribution.clinicShare}), 0)::integer`.as(
              'clinic_revenue'
            ),
          dentistPayouts:
            sql<number>`COALESCE(SUM(${paymentDistribution.dentistShare}), 0)::integer`.as(
              'dentist_payouts'
            ),
        })
        .from(paymentDistribution)
        .innerJoin(payment, eq(paymentDistribution.paymentId, payment.id))
        .where(
          and(
            eq(payment.organizationId, organizationId),
            gte(payment.receivedAt, periodStart),
            lt(payment.receivedAt, periodEndPlusOne)
          )
        ),
      this.db
        .select({
          totalExpenses: sql<number>`COALESCE(SUM(${expense.totalAmount}), 0)::integer`.as(
            'total_expenses'
          ),
        })
        .from(expense)
        .where(
          and(
            eq(expense.organizationId, organizationId),
            gte(expense.createdAt, periodStart),
            lt(expense.createdAt, periodEndPlusOne)
          )
        ),
    ]);

    const totalRevenue = Number(revenueResult[0]?.totalRevenue ?? 0);
    const clinicRevenue = Number(revenueResult[0]?.clinicRevenue ?? 0);
    const dentistPayouts = Number(revenueResult[0]?.dentistPayouts ?? 0);
    const totalExpenses = Number(expensesResult[0]?.totalExpenses ?? 0);
    const netClinicRevenue = clinicRevenue - totalExpenses;

    return {
      totalRevenue,
      clinicRevenue,
      dentistPayouts,
      totalExpenses,
      netClinicRevenue,
    };
  }

  private async getDentistEarnings(
    organizationId: string,
    periodStart: Date,
    periodEnd: Date,
    sortBy?: string,
    sortOrder?: string
  ): Promise<DentistEarning[]> {
    const sortDir = sortOrder === 'asc' ? asc : desc;
    const sortField = sortBy ?? 'totalEarnings';

    const sortFieldMap = {
      dentistName: sql`dentist_name`,
      commissionRate: dentist.commissionRate,
      procedureCount: sql`procedure_count`,
      totalEarnings: sql`total_earnings`,
    } as const;

    const orderByField =
      sortFieldMap[sortField as keyof typeof sortFieldMap] ?? sql`total_earnings`;

    const results = await this.db
      .select({
        dentistId: dentist.id,
        dentistName: sql<string>`${user.name}`.as('dentist_name'),
        commissionRate: dentist.commissionRate,
        totalEarnings:
          sql<number>`COALESCE(SUM(${paymentDistribution.dentistShare}), 0)::integer`.as(
            'total_earnings'
          ),
        procedureCount: sql<number>`COUNT(DISTINCT ${paymentDistribution.procedureId})::integer`.as(
          'procedure_count'
        ),
      })
      .from(paymentDistribution)
      .innerJoin(payment, eq(paymentDistribution.paymentId, payment.id))
      .innerJoin(dentist, eq(paymentDistribution.dentistId, dentist.id))
      .innerJoin(user, eq(dentist.userId, user.id))
      .where(
        and(
          eq(payment.organizationId, organizationId),
          gte(payment.receivedAt, periodStart),
          lt(payment.receivedAt, addDays(periodEnd, 1)),
          isNull(dentist.deletedAt)
        )
      )
      .groupBy(dentist.id, user.name, dentist.commissionRate)
      .orderBy(sortDir(orderByField));

    return results.map((r) => ({
      dentistId: r.dentistId,
      dentistName: r.dentistName || 'Unknown',
      commissionRate: Number(r.commissionRate),
      totalEarnings: Number(r.totalEarnings),
      procedureCount: Number(r.procedureCount),
    }));
  }

  private async getRecentTransactions(
    organizationId: string,
    limit: number = 10,
    periodStart?: Date,
    periodEnd?: Date,
    sortBy?: string,
    sortOrder?: string
  ): Promise<RecentTransaction[]> {
    const sortDir = sortOrder === 'asc' ? asc : desc;
    const sortField = sortBy ?? 'receivedAt';

    const sortFieldMap = {
      receivedAt: payment.receivedAt,
      invoiceNumber: invoice.invoiceNumber,
      totalAmount: payment.amount,
      clinicShare: sql`clinic_share`,
      dentistShare: sql`dentist_share`,
    } as const;

    const orderByField = sortFieldMap[sortField as keyof typeof sortFieldMap] ?? payment.receivedAt;

    const conditions = [eq(payment.organizationId, organizationId)];

    if (periodStart && periodEnd) {
      const periodEndPlusOne = addDays(periodEnd, 1);
      conditions.push(gte(payment.receivedAt, periodStart));
      conditions.push(lt(payment.receivedAt, periodEndPlusOne));
    }

    const results = await this.db
      .select({
        paymentId: payment.id,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        patientFirstName: patient.firstName,
        patientLastName: patient.lastName,
        totalAmount: payment.amount,
        receivedAt: payment.receivedAt,
        clinicShare: sql<number>`COALESCE(SUM(${paymentDistribution.clinicShare}), 0)::integer`.as(
          'clinic_share'
        ),
        dentistShare:
          sql<number>`COALESCE(SUM(${paymentDistribution.dentistShare}), 0)::integer`.as(
            'dentist_share'
          ),
      })
      .from(payment)
      .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
      .innerJoin(patient, eq(invoice.patientId, patient.id))
      .leftJoin(paymentDistribution, eq(paymentDistribution.paymentId, payment.id))
      .where(and(...conditions))
      .groupBy(
        payment.id,
        invoice.id,
        invoice.invoiceNumber,
        patient.firstName,
        patient.lastName,
        payment.amount,
        payment.receivedAt
      )
      .orderBy(sortDir(orderByField))
      .limit(limit);

    return results.map((r) => ({
      paymentId: r.paymentId,
      invoiceId: r.invoiceId,
      invoiceNumber: r.invoiceNumber,
      patientName: `${r.patientFirstName} ${r.patientLastName}`.trim(),
      totalAmount: Number(r.totalAmount),
      clinicShare: Number(r.clinicShare),
      dentistShare: Number(r.dentistShare),
      receivedAt: r.receivedAt.toISOString(),
    }));
  }
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
