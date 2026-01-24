import { ensureOrganizationAccess } from '../../../lib/access-control';

export { ensureOrganizationAccess };

export interface ProcedureForDistribution {
  id: string;
  treatmentPlanId: string;
  dentistId: string | null;
  cost: number;
  scheduledAt: Date | null;
  stepOrder: number;
}

export interface PaymentDistribution {
  procedureId: string;
  dentistId: string | null;
  amount: number;
}

export function distributePaymentToProcedures(
  paidAmount: number,
  procedures: ProcedureForDistribution[]
): PaymentDistribution[] {
  const sorted = [...procedures].sort((a, b) => {
    if (a.scheduledAt && b.scheduledAt) {
      return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
    }
    if (a.scheduledAt && !b.scheduledAt) return -1;
    if (!a.scheduledAt && b.scheduledAt) return 1;
    return a.stepOrder - b.stepOrder;
  });

  let remaining = paidAmount;
  const distributions: PaymentDistribution[] = [];

  for (const proc of sorted) {
    if (remaining <= 0) break;
    const covered = Math.min(remaining, proc.cost);
    distributions.push({
      procedureId: proc.id,
      dentistId: proc.dentistId,
      amount: covered,
    });
    remaining -= covered;
  }

  return distributions;
}

export function calculateCommissionSplit(
  amount: number,
  commissionRate: number
): { dentistShare: number; clinicShare: number } {
  const dentistShare = Math.round((amount * commissionRate) / 100);
  const clinicShare = amount - dentistShare;
  return { dentistShare, clinicShare };
}
