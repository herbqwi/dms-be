import { ERROR_MESSAGES } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '../../../lib/exceptions';

export const ensureOrganizationAccess = (activeOrganizationId: string | null): string => {
  if (!activeOrganizationId) {
    throw new BadRequestException(ERROR_MESSAGES.NO_ACTIVE_ORGANIZATION);
  }
  return activeOrganizationId;
};

export const checkInvoiceAccess = async (
  db: Database,
  invoiceId: string,
  activeOrganizationId: string | null
): Promise<void> => {
  const organizationId = ensureOrganizationAccess(activeOrganizationId);

  const existingInvoice = await db.query.invoice.findFirst({
    where: (invoices, { eq }) => eq(invoices.id, invoiceId),
    columns: { id: true, organizationId: true },
  });

  if (!existingInvoice) {
    throw new NotFoundException('Invoice not found');
  }

  if (existingInvoice.organizationId !== organizationId) {
    throw new ForbiddenException('You do not have access to this invoice');
  }
};

export const checkPaymentAccess = async (
  db: Database,
  paymentId: string,
  invoiceId: string
): Promise<void> => {
  const existingPayment = await db.query.payment.findFirst({
    where: (payments, { eq, and }) =>
      and(eq(payments.id, paymentId), eq(payments.invoiceId, invoiceId)),
    columns: { id: true },
  });

  if (!existingPayment) {
    throw new NotFoundException('Payment not found');
  }
};

export const generateInvoiceNumber = (organizationId: string): string => {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  const orgPrefix = organizationId.substring(0, 4).toUpperCase();
  return `INV-${orgPrefix}-${timestamp}-${random}`;
};
