import { and, desc, eq, gte, inArray, lt, sql, sum } from 'drizzle-orm';
import { format } from 'date-fns';

import type { Database } from '../../../db';
import {
  dentist,
  invoice,
  patient,
  payment,
  paymentDistribution,
  treatmentPlan,
  treatmentProcedure,
  user,
} from '../../../db/schema';
import {
  calculateCommissionSplit,
  distributePaymentToProcedures,
  ensureOrganizationAccess,
  type ProcedureForDistribution,
} from './treasury.helpers';
import type {
  DentistEarning,
  RecentTransaction,
  TreasuryBalanceResponse,
  TreasuryQueryFilters,
  TreasurySummaryResponse,
} from './treasury.schema';

export class TreasuryService {
  constructor(private db: Database) {}

  async getTreasuryBalance(
    activeOrganizationId: string | null,
    query: TreasuryQueryFilters
  ): Promise<TreasuryBalanceResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const { totalRevenue, clinicRevenue, dentistPayouts } = await this.calculateTreasuryTotals(
      organizationId,
      query.startDate,
      query.endDate
    );
    return {
      totalRevenue,
      clinicRevenue,
      dentistPayouts,
      period:
        query.startDate && query.endDate
          ? {
              start: format(query.startDate, 'yyyy-MM-dd'),
              end: format(query.endDate, 'yyyy-MM-dd'),
            }
          : null,
    };
  }

  async getTreasurySummary(
    activeOrganizationId: string | null,
    query: TreasuryQueryFilters
  ): Promise<TreasurySummaryResponse> {
    const organizationId = ensureOrganizationAccess(activeOrganizationId);
    const { totalRevenue, clinicRevenue, dentistPayouts, dentistEarningsMap } =
      await this.calculateTreasuryTotals(organizationId, query.startDate, query.endDate);
    const dentistIds = Array.from(dentistEarningsMap.keys());
    const dentistDetails = dentistIds.length > 0
      ? await this.db
          .select({
            dentistId: dentist.id,
            dentistName: user.name,
            commissionRate: dentist.commissionRate,
          })
          .from(dentist)
          .innerJoin(user, eq(dentist.userId, user.id))
          .where(inArray(dentist.id, dentistIds))
      : [];
    const dentistDetailsMap = new Map(dentistDetails.map((d) => [d.dentistId, d]));
    const byDentist: DentistEarning[] = Array.from(dentistEarningsMap.entries()).map(
      ([dentistId, data]) => {
        const details = dentistDetailsMap.get(dentistId);
        return {
          dentistId,
          dentistName: details?.dentistName ?? 'Unknown',
          commissionRate: details?.commissionRate ?? 100,
          totalEarnings: data.earnings,
          procedureCount: data.procedureCount,
        };
      }
    );
    byDentist.sort((a, b) => b.totalEarnings - a.totalEarnings);
    const recentTransactions = await this.getRecentTransactions(
      organizationId,
      query.startDate,
      query.endDate
    );
    return {
      totalRevenue,
      clinicRevenue,
      dentistPayouts,
      byDentist,
      recentTransactions,
    };
  }

  private async calculateTreasuryTotals(
    organizationId: string,
    startDate?: Date,
    endDate?: Date
  ): Promise<{
    totalRevenue: number;
    clinicRevenue: number;
    dentistPayouts: number;
    dentistEarningsMap: Map<string, { earnings: number; procedureCount: number }>;
  }> {
    const paymentConditions = [
      eq(invoice.organizationId, organizationId),
      sql`${invoice.status} != 'cancelled'`,
    ];
    if (startDate) {
      paymentConditions.push(gte(payment.receivedAt, startDate));
    }
    if (endDate) {
      paymentConditions.push(lt(payment.receivedAt, endDate));
    }
    const payments = await this.db
      .select({
        paymentId: payment.id,
        amount: payment.amount,
        invoiceId: payment.invoiceId,
        treatmentPlanId: invoice.treatmentPlanId,
        invoicePaidAmount: invoice.paidAmount,
      })
      .from(payment)
      .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
      .where(and(...paymentConditions));
    if (payments.length === 0) {
      return {
        totalRevenue: 0,
        clinicRevenue: 0,
        dentistPayouts: 0,
        dentistEarningsMap: new Map(),
      };
    }
    const paymentIds = payments.map((p) => p.paymentId);
    const storedDistributions = await this.db
      .select({
        paymentId: paymentDistribution.paymentId,
        dentistId: paymentDistribution.dentistId,
        amount: paymentDistribution.amount,
        dentistShare: paymentDistribution.dentistShare,
        clinicShare: paymentDistribution.clinicShare,
        commissionRate: paymentDistribution.commissionRate,
      })
      .from(paymentDistribution)
      .where(inArray(paymentDistribution.paymentId, paymentIds));
    const distributionsByPayment = new Map<string, typeof storedDistributions>();
    for (const dist of storedDistributions) {
      const existing = distributionsByPayment.get(dist.paymentId) ?? [];
      existing.push(dist);
      distributionsByPayment.set(dist.paymentId, existing);
    }
    const paymentsWithDistributions = new Set(distributionsByPayment.keys());
    const paymentsWithoutDistributions = payments.filter(
      (p) => !paymentsWithDistributions.has(p.paymentId)
    );
    let totalRevenue = 0;
    let clinicRevenue = 0;
    let dentistPayouts = 0;
    const dentistEarningsMap = new Map<string, { earnings: number; procedureCount: number }>();
    for (const pmt of payments) {
      totalRevenue += pmt.amount;
      const dists = distributionsByPayment.get(pmt.paymentId);
      if (dists && dists.length > 0) {
        for (const dist of dists) {
          clinicRevenue += dist.clinicShare;
          dentistPayouts += dist.dentistShare;
          if (dist.dentistShare > 0) {
            const existing = dentistEarningsMap.get(dist.dentistId) ?? {
              earnings: 0,
              procedureCount: 0,
            };
            existing.earnings += dist.dentistShare;
            existing.procedureCount += 1;
            dentistEarningsMap.set(dist.dentistId, existing);
          }
        }
      }
    }
    if (paymentsWithoutDistributions.length > 0) {
      const treatmentPlanIds = [
        ...new Set(
          paymentsWithoutDistributions
            .map((p) => p.treatmentPlanId)
            .filter((id): id is string => id !== null)
        ),
      ];
      const proceduresMap = new Map<string, ProcedureForDistribution[]>();
      const dentistRatesMap = new Map<string, number>();
      if (treatmentPlanIds.length > 0) {
        const procedures = await this.db
          .select({
            id: treatmentProcedure.id,
            treatmentPlanId: treatmentProcedure.treatmentPlanId,
            dentistId: treatmentProcedure.dentistId,
            cost: treatmentProcedure.cost,
            scheduledAt: treatmentProcedure.scheduledAt,
            stepOrder: treatmentProcedure.stepOrder,
          })
          .from(treatmentProcedure)
          .where(inArray(treatmentProcedure.treatmentPlanId, treatmentPlanIds));
        for (const proc of procedures) {
          const existing = proceduresMap.get(proc.treatmentPlanId) ?? [];
          existing.push(proc);
          proceduresMap.set(proc.treatmentPlanId, existing);
        }
        const treatmentPlansWithDentists = await this.db
          .select({
            treatmentPlanId: treatmentPlan.id,
            dentistId: treatmentPlan.dentistId,
          })
          .from(treatmentPlan)
          .where(inArray(treatmentPlan.id, treatmentPlanIds));
        const treatmentPlanDentistMap = new Map(
          treatmentPlansWithDentists.map((tp) => [tp.treatmentPlanId, tp.dentistId])
        );
        for (const [planId, procs] of proceduresMap) {
          const planDentistId = treatmentPlanDentistMap.get(planId);
          for (const proc of procs) {
            if (!proc.dentistId && planDentistId) {
              proc.dentistId = planDentistId;
            }
          }
        }
        const allDentistIds = [
          ...new Set([
            ...procedures.map((p) => p.dentistId).filter((id): id is string => id !== null),
            ...treatmentPlansWithDentists.map((tp) => tp.dentistId),
          ]),
        ];
        if (allDentistIds.length > 0) {
          const dentists = await this.db
            .select({
              id: dentist.id,
              commissionRate: dentist.commissionRate,
            })
            .from(dentist)
            .where(inArray(dentist.id, allDentistIds));
          for (const d of dentists) {
            dentistRatesMap.set(d.id, d.commissionRate);
          }
        }
      }
      for (const pmt of paymentsWithoutDistributions) {
        if (!pmt.treatmentPlanId) {
          clinicRevenue += pmt.amount;
          continue;
        }
        const procedures = proceduresMap.get(pmt.treatmentPlanId) ?? [];
        if (procedures.length === 0) {
          clinicRevenue += pmt.amount;
          continue;
        }
        const distributions = distributePaymentToProcedures(pmt.amount, procedures);
        for (const dist of distributions) {
          const commissionRate = dist.dentistId ? (dentistRatesMap.get(dist.dentistId) ?? 100) : 0;
          const { dentistShare, clinicShare } = calculateCommissionSplit(dist.amount, commissionRate);
          clinicRevenue += clinicShare;
          dentistPayouts += dentistShare;
          if (dist.dentistId && dentistShare > 0) {
            const existing = dentistEarningsMap.get(dist.dentistId) ?? {
              earnings: 0,
              procedureCount: 0,
            };
            existing.earnings += dentistShare;
            existing.procedureCount += 1;
            dentistEarningsMap.set(dist.dentistId, existing);
          }
        }
      }
    }
    return {
      totalRevenue,
      clinicRevenue,
      dentistPayouts,
      dentistEarningsMap,
    };
  }

  private async getRecentTransactions(
    organizationId: string,
    startDate?: Date,
    endDate?: Date,
    limit = 20
  ): Promise<RecentTransaction[]> {
    const conditions = [
      eq(invoice.organizationId, organizationId),
      sql`${invoice.status} != 'cancelled'`,
    ];
    if (startDate) {
      conditions.push(gte(payment.receivedAt, startDate));
    }
    if (endDate) {
      conditions.push(lt(payment.receivedAt, endDate));
    }
    const recentPayments = await this.db
      .select({
        paymentId: payment.id,
        amount: payment.amount,
        receivedAt: payment.receivedAt,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        treatmentPlanId: invoice.treatmentPlanId,
        patientFirstName: patient.firstName,
        patientLastName: patient.lastName,
      })
      .from(payment)
      .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
      .innerJoin(patient, eq(invoice.patientId, patient.id))
      .where(and(...conditions))
      .orderBy(desc(payment.receivedAt))
      .limit(limit);
    const paymentIds = recentPayments.map((p) => p.paymentId);
    const storedDistributions = paymentIds.length > 0
      ? await this.db
          .select({
            paymentId: paymentDistribution.paymentId,
            dentistShare: paymentDistribution.dentistShare,
            clinicShare: paymentDistribution.clinicShare,
          })
          .from(paymentDistribution)
          .where(inArray(paymentDistribution.paymentId, paymentIds))
      : [];
    const distributionTotals = new Map<string, { clinicShare: number; dentistShare: number }>();
    for (const dist of storedDistributions) {
      const existing = distributionTotals.get(dist.paymentId) ?? { clinicShare: 0, dentistShare: 0 };
      existing.clinicShare += dist.clinicShare;
      existing.dentistShare += dist.dentistShare;
      distributionTotals.set(dist.paymentId, existing);
    }
    const paymentsWithoutDistributions = recentPayments.filter(
      (p) => !distributionTotals.has(p.paymentId) && p.treatmentPlanId
    );
    let proceduresMap = new Map<string, ProcedureForDistribution[]>();
    let dentistRatesMap = new Map<string, number>();
    if (paymentsWithoutDistributions.length > 0) {
      const treatmentPlanIds = [
        ...new Set(
          paymentsWithoutDistributions
            .map((p) => p.treatmentPlanId)
            .filter((id): id is string => id !== null)
        ),
      ];
      if (treatmentPlanIds.length > 0) {
        const procedures = await this.db
          .select({
            id: treatmentProcedure.id,
            treatmentPlanId: treatmentProcedure.treatmentPlanId,
            dentistId: treatmentProcedure.dentistId,
            cost: treatmentProcedure.cost,
            scheduledAt: treatmentProcedure.scheduledAt,
            stepOrder: treatmentProcedure.stepOrder,
          })
          .from(treatmentProcedure)
          .where(inArray(treatmentProcedure.treatmentPlanId, treatmentPlanIds));
        for (const proc of procedures) {
          const existing = proceduresMap.get(proc.treatmentPlanId) ?? [];
          existing.push(proc);
          proceduresMap.set(proc.treatmentPlanId, existing);
        }
        const treatmentPlansWithDentists = await this.db
          .select({
            treatmentPlanId: treatmentPlan.id,
            dentistId: treatmentPlan.dentistId,
          })
          .from(treatmentPlan)
          .where(inArray(treatmentPlan.id, treatmentPlanIds));
        const treatmentPlanDentistMap = new Map(
          treatmentPlansWithDentists.map((tp) => [tp.treatmentPlanId, tp.dentistId])
        );
        for (const [planId, procs] of proceduresMap) {
          const planDentistId = treatmentPlanDentistMap.get(planId);
          for (const proc of procs) {
            if (!proc.dentistId && planDentistId) {
              proc.dentistId = planDentistId;
            }
          }
        }
        const allDentistIds = [
          ...new Set([
            ...procedures.map((p) => p.dentistId).filter((id): id is string => id !== null),
            ...treatmentPlansWithDentists.map((tp) => tp.dentistId),
          ]),
        ];
        if (allDentistIds.length > 0) {
          const dentists = await this.db
            .select({
              id: dentist.id,
              commissionRate: dentist.commissionRate,
            })
            .from(dentist)
            .where(inArray(dentist.id, allDentistIds));
          for (const d of dentists) {
            dentistRatesMap.set(d.id, d.commissionRate);
          }
        }
      }
    }
    return recentPayments.map((pmt) => {
      const storedTotals = distributionTotals.get(pmt.paymentId);
      if (storedTotals) {
        return {
          paymentId: pmt.paymentId,
          invoiceId: pmt.invoiceId,
          invoiceNumber: pmt.invoiceNumber,
          patientName: `${pmt.patientFirstName} ${pmt.patientLastName}`,
          totalAmount: pmt.amount,
          clinicShare: storedTotals.clinicShare,
          dentistShare: storedTotals.dentistShare,
          receivedAt: pmt.receivedAt,
        };
      }
      let clinicShare = pmt.amount;
      let dentistShare = 0;
      if (pmt.treatmentPlanId) {
        const procedures = proceduresMap.get(pmt.treatmentPlanId) ?? [];
        if (procedures.length > 0) {
          const distributions = distributePaymentToProcedures(pmt.amount, procedures);
          clinicShare = 0;
          dentistShare = 0;
          for (const dist of distributions) {
            const commissionRate = dist.dentistId
              ? (dentistRatesMap.get(dist.dentistId) ?? 100)
              : 0;
            const split = calculateCommissionSplit(dist.amount, commissionRate);
            clinicShare += split.clinicShare;
            dentistShare += split.dentistShare;
          }
        }
      }
      return {
        paymentId: pmt.paymentId,
        invoiceId: pmt.invoiceId,
        invoiceNumber: pmt.invoiceNumber,
        patientName: `${pmt.patientFirstName} ${pmt.patientLastName}`,
        totalAmount: pmt.amount,
        clinicShare,
        dentistShare,
        receivedAt: pmt.receivedAt,
      };
    });
  }
}
