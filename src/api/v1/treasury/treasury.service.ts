import { format } from 'date-fns';
import { and, asc, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';

import { toDecimalString } from '../../../lib/money';

import type { Database } from '../../../db';
import { monetaryMapper } from '../../../db/schema/helpers';
import {
  dentist,
  expense,
  invoice,
  member,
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

    const totals = await this.getTotals(organizationId, periodStart, periodEnd);

    return {
      ...totals,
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
    totalRevenue: string;
    clinicRevenue: string;
    dentistPayouts: string;
    totalExpenses: string;
    netClinicRevenue: string;
  }> {
    const periodEndPlusOne = periodStart && periodEnd ? addDays(periodEnd, 1) : null;

    const revenueTimeCond =
      periodStart && periodEndPlusOne
        ? sql`AND p.received_at >= ${periodStart} AND p.received_at < ${periodEndPlusOne}`
        : sql``;

    const expenseTimeCond =
      periodStart && periodEndPlusOne
        ? sql`AND e.created_at >= ${periodStart} AND e.created_at < ${periodEndPlusOne}`
        : sql``;

    const [result] = await this.db.execute<{
      total_revenue: string;
      clinic_revenue: string;
      dentist_payouts: string;
      total_expenses: string;
    }>(sql`
      SELECT
        COALESCE((
          SELECT SUM(pd.amount)::numeric(30,12)
          FROM ${paymentDistribution} pd
          INNER JOIN ${payment} p ON p.id = pd.payment_id
          WHERE p.organization_id = ${organizationId} ${revenueTimeCond}
        ), 0) AS total_revenue,
        COALESCE((
          SELECT SUM(pd.clinic_share)::numeric(30,12)
          FROM ${paymentDistribution} pd
          INNER JOIN ${payment} p ON p.id = pd.payment_id
          WHERE p.organization_id = ${organizationId} ${revenueTimeCond}
        ), 0) AS clinic_revenue,
        COALESCE((
          SELECT SUM(pd.dentist_share)::numeric(30,12)
          FROM ${paymentDistribution} pd
          INNER JOIN ${payment} p ON p.id = pd.payment_id
          WHERE p.organization_id = ${organizationId} ${revenueTimeCond}
        ), 0) AS dentist_payouts,
        COALESCE((
          SELECT SUM(e.total_amount)::numeric(30,12)
          FROM ${expense} e
          WHERE e.organization_id = ${organizationId} ${expenseTimeCond}
        ), 0) AS total_expenses
    `);

    const totalRevenue = toDecimalString(result?.total_revenue);
    const clinicRevenue = toDecimalString(result?.clinic_revenue);
    const dentistPayouts = toDecimalString(result?.dentist_payouts);
    const totalExpenses = toDecimalString(result?.total_expenses);
    const netClinicRevenue = toDecimalString(parseFloat(clinicRevenue) - parseFloat(totalExpenses));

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
      visitCount: sql`visit_count`,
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
          sql<string>`COALESCE(SUM(${paymentDistribution.dentistShare}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('total_earnings'),
        visitCount: sql<number>`COUNT(DISTINCT ${paymentDistribution.visitId})::integer`.as(
          'visit_count'
        ),
      })
      .from(paymentDistribution)
      .innerJoin(payment, eq(paymentDistribution.paymentId, payment.id))
      .innerJoin(dentist, eq(paymentDistribution.dentistId, dentist.id))
      .innerJoin(member, eq(dentist.memberId, member.id))
      .innerJoin(user, eq(member.userId, user.id))
      .where(and(...conditions))
      .groupBy(dentist.id, user.name, dentist.commissionRate)
      .orderBy(sortDir(orderByField));

    return results.map((r) => ({
      dentistId: r.dentistId,
      dentistName: r.dentistName || 'Unknown',
      commissionRate: Number(r.commissionRate),
      totalEarnings: r.totalEarnings,
      visitCount: Number(r.visitCount),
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
    const sortField = sortBy ?? 'createdAt';

    const sortFieldMap = {
      createdAt: payment.createdAt,
      receivedAt: payment.receivedAt,
      invoiceNumber: invoice.invoiceNumber,
      totalAmount: payment.amount,
      clinicShare: sql`clinic_share`,
      dentistShare: sql`dentist_share`,
    } as const;

    const orderByField = sortFieldMap[sortField as keyof typeof sortFieldMap] ?? payment.createdAt;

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
        patientName: sql<string>`TRIM(CONCAT(${patient.firstName}, ' ', ${patient.lastName}))`.as(
          'patient_name'
        ),
        totalAmount: payment.amount,
        receivedAt: payment.receivedAt,
        clinicShare:
          sql<string>`COALESCE(SUM(${paymentDistribution.clinicShare}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('clinic_share'),
        dentistShare:
          sql<string>`COALESCE(SUM(${paymentDistribution.dentistShare}), 0)::numeric(30,12)`
            .mapWith(monetaryMapper)
            .as('dentist_share'),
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
      patientName: r.patientName,
      totalAmount: r.totalAmount,
      clinicShare: r.clinicShare,
      dentistShare: r.dentistShare,
      receivedAt: r.receivedAt.toISOString(),
    }));
  }
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
