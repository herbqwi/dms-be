import { format } from 'date-fns';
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
    const periodStart = query?.startDate ? new Date(query.startDate) : null;
    const periodEnd = query?.endDate ? new Date(query.endDate) : null;

    const revenueConditions = [eq(payment.organizationId, organizationId)];
    const expenseConditions = [eq(expense.organizationId, organizationId)];

    if (periodStart && periodEnd) {
      const periodEndPlusOne = addDays(periodEnd, 1);
      revenueConditions.push(gte(payment.receivedAt, periodStart));
      revenueConditions.push(lt(payment.receivedAt, periodEndPlusOne));
      expenseConditions.push(gte(expense.createdAt, periodStart));
      expenseConditions.push(lt(expense.createdAt, periodEndPlusOne));
    }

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
        .where(and(...revenueConditions)),
      this.db
        .select({
          totalExpenses: sql<number>`COALESCE(SUM(${expense.totalAmount}), 0)::integer`.as(
            'total_expenses'
          ),
        })
        .from(expense)
        .where(and(...expenseConditions)),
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
      period:
        periodStart && periodEnd
          ? {
              start: format(periodStart, 'yyyy-MM-dd'),
              end: format(periodEnd, 'yyyy-MM-dd'),
            }
          : null,
    };
  }

  async getSummary(
    organizationId: string,
    query?: TreasuryQuery
  ): Promise<TreasurySummaryResponse> {
    const periodStart = query?.startDate ? new Date(query.startDate) : null;
    const periodEnd = query?.endDate ? new Date(query.endDate) : null;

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
    periodStart: Date | null,
    periodEnd: Date | null
  ): Promise<{
    totalRevenue: number;
    clinicRevenue: number;
    dentistPayouts: number;
    totalExpenses: number;
    netClinicRevenue: number;
  }> {
    const revenueConditions = [eq(payment.organizationId, organizationId)];
    const expenseConditions = [eq(expense.organizationId, organizationId)];

    if (periodStart && periodEnd) {
      const periodEndPlusOne = addDays(periodEnd, 1);
      revenueConditions.push(gte(payment.receivedAt, periodStart));
      revenueConditions.push(lt(payment.receivedAt, periodEndPlusOne));
      expenseConditions.push(gte(expense.createdAt, periodStart));
      expenseConditions.push(lt(expense.createdAt, periodEndPlusOne));
    }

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
        .where(and(...revenueConditions)),
      this.db
        .select({
          totalExpenses: sql<number>`COALESCE(SUM(${expense.totalAmount}), 0)::integer`.as(
            'total_expenses'
          ),
        })
        .from(expense)
        .where(and(...expenseConditions)),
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
    periodStart: Date | null,
    periodEnd: Date | null,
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

    const conditions = [eq(payment.organizationId, organizationId), isNull(dentist.deletedAt)];

    if (periodStart && periodEnd) {
      conditions.push(gte(payment.receivedAt, periodStart));
      conditions.push(lt(payment.receivedAt, addDays(periodEnd, 1)));
    }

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
      .where(and(...conditions))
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
    periodStart?: Date | null,
    periodEnd?: Date | null,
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
