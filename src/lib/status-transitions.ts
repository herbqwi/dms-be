import { BadRequestException } from './exceptions';

export type TreatmentPlanStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
export type InvoiceStatus = 'draft' | 'pending' | 'partial' | 'paid' | 'overdue' | 'cancelled';

const TREATMENT_PLAN_TRANSITIONS: Record<TreatmentPlanStatus, TreatmentPlanStatus[]> = {
  pending: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled', 'pending'],
  completed: ['in_progress'],
  cancelled: ['pending'],
};

const INVOICE_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: ['pending', 'cancelled'],
  pending: ['partial', 'paid', 'overdue', 'cancelled'],
  partial: ['paid', 'overdue', 'cancelled'],
  paid: [],
  overdue: ['partial', 'paid', 'cancelled'],
  cancelled: [],
};

export const validateTreatmentPlanStatusTransition = (
  currentStatus: TreatmentPlanStatus,
  newStatus: TreatmentPlanStatus
): void => {
  if (currentStatus === newStatus) {
    return;
  }

  const allowedTransitions = TREATMENT_PLAN_TRANSITIONS[currentStatus];
  if (!allowedTransitions?.includes(newStatus)) {
    throw new BadRequestException(
      `Cannot change treatment plan status from '${currentStatus}' to '${newStatus}'`
    );
  }
};

export const validateInvoiceStatusTransition = (
  currentStatus: InvoiceStatus,
  newStatus: InvoiceStatus
): void => {
  if (currentStatus === newStatus) {
    return;
  }

  const allowedTransitions = INVOICE_TRANSITIONS[currentStatus];
  if (!allowedTransitions?.includes(newStatus)) {
    throw new BadRequestException(
      `Cannot change invoice status from '${currentStatus}' to '${newStatus}'`
    );
  }
};
