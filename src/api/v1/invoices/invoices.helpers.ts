import type { Database } from '../../../db';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import { NotFoundException } from '../../../lib/exceptions';

export { ensureOrganizationAccess };

export const checkInvoiceAccess = createAccessChecker('Invoice', async (db, invoiceId) =>
  db.query.invoice.findFirst({
    where: (i, { eq }) => eq(i.id, invoiceId),
    columns: { id: true, organizationId: true },
  })
);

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
