import { endOfMonth, format, startOfMonth } from 'date-fns';
import { and, desc, eq, gte, isNull, lt, sql } from 'drizzle-orm';

import type { Database } from '../../../db';
import { dentist, invoice, patient, payment, paymentDistribution, user } from '../../../db/schema';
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

    const [result] = await this.db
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
          lt(payment.receivedAt, addDays(periodEnd, 1))
        )
      );

    return {
      totalRevenue: Number(result?.totalRevenue ?? 0),
      clinicRevenue: Number(result?.clinicRevenue ?? 0),
      dentistPayouts: Number(result?.dentistPayouts ?? 0),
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
      this.getDentistEarnings(organizationId, periodStart, periodEnd),
      this.getRecentTransactions(organizationId),
    ]);

    return {
      ...totals,
      byDentist: dentistEarnings,
      recentTransactions: transactions,
    };
  }

  private async getTotals(
    organizationId: string,
    periodStart: Date,
    periodEnd: Date
  ): Promise<{ totalRevenue: number; clinicRevenue: number; dentistPayouts: number }> {
    const [result] = await this.db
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
          lt(payment.receivedAt, addDays(periodEnd, 1))
        )
      );

    return {
      totalRevenue: Number(result?.totalRevenue ?? 0),
      clinicRevenue: Number(result?.clinicRevenue ?? 0),
      dentistPayouts: Number(result?.dentistPayouts ?? 0),
    };
  }

  private async getDentistEarnings(
    organizationId: string,
    periodStart: Date,
    periodEnd: Date
  ): Promise<DentistEarning[]> {
    const results = await this.db
      .select({
        dentistId: dentist.id,
        dentistName: sql<string>`CONCAT(${user.name})`.as('dentist_name'),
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
      .orderBy(desc(sql`total_earnings`));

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
    limit: number = 10
  ): Promise<RecentTransaction[]> {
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
      .where(eq(payment.organizationId, organizationId))
      .groupBy(
        payment.id,
        invoice.id,
        invoice.invoiceNumber,
        patient.firstName,
        patient.lastName,
        payment.amount,
        payment.receivedAt
      )
      .orderBy(desc(payment.receivedAt))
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
