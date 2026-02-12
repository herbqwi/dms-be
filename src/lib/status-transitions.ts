import { BadRequestException } from './exceptions';

export type VisitStatus =
  | 'draft'
  | 'scheduled'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'no_show'
  | 'late';
export type InvoiceStatus = 'draft' | 'pending' | 'partial' | 'paid' | 'overdue' | 'cancelled';

const VISIT_TRANSITIONS: Record<VisitStatus, VisitStatus[]> = {
  draft: ['scheduled', 'in_progress', 'cancelled'],
  scheduled: ['confirmed', 'in_progress', 'cancelled', 'draft', 'no_show'],
  confirmed: ['in_progress', 'cancelled', 'scheduled', 'no_show', 'late'],
  in_progress: ['completed', 'cancelled'],
  completed: ['in_progress'],
  cancelled: ['draft'],
  no_show: ['scheduled', 'draft'],
  late: ['in_progress', 'cancelled'],
};

const INVOICE_TRANSITIONS: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: ['pending', 'cancelled'],
  pending: ['partial', 'paid', 'overdue', 'cancelled'],
  partial: ['paid', 'overdue', 'cancelled'],
  paid: [],
  overdue: ['partial', 'paid', 'cancelled'],
  cancelled: [],
};

export const validateVisitStatusTransition = (
  currentStatus: VisitStatus,
  newStatus: VisitStatus
): void => {
  if (currentStatus === newStatus) {
    return;
  }

  const allowedTransitions = VISIT_TRANSITIONS[currentStatus];
  if (!allowedTransitions?.includes(newStatus)) {
    throw new BadRequestException(
      `Cannot change visit status from '${currentStatus}' to '${newStatus}'`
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
