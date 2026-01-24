import { OpenAPIHono } from '@hono/zod-openapi';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { createAuditLogger, extractAuditContext } from '../../../lib/audit';
import {
  triggerInvoiceCreatedNotification,
  triggerPaymentReceivedNotification,
} from '../../../lib/notification-triggers';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  addPaymentRoute,
  cancelInvoiceRoute,
  createInvoiceRoute,
  deleteInvoiceRoute,
  deletePaymentRoute,
  getInvoiceRoute,
  getInvoicesRoute,
  issueInvoiceRoute,
  updateInvoiceRoute,
} from './invoices.openapi';
import { InvoicesService } from './invoices.service';

const createAuditLoggerForContext = (
  db: Database,
  c: Parameters<typeof extractAuditContext>[0]
) => {
  return createAuditLogger(db, extractAuditContext(c));
};

export const invoicesRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const invoicesService = new InvoicesService(db);

  app.use('*', requireAuth);

  app.openapi(createInvoiceRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_CREATE);
    const userId = c.get('user')?.id;
    const input = c.req.valid('json');

    const inv = await invoicesService.createInvoice(organizationId, input);

    createAuditLoggerForContext(db, c).logCreate('invoice', inv.id, {
      invoiceNumber: inv.invoiceNumber,
      totalAmount: inv.totalAmount,
      patientId: inv.patientId,
    });

    if (userId && inv.patient) {
      triggerInvoiceCreatedNotification(db, userId, organizationId, {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        patientId: inv.patientId,
        patientFirstName: inv.patient.firstName,
        patientLastName: inv.patient.lastName,
      }).catch(() => {});
    }

    return c.json(inv, 201);
  });

  app.openapi(getInvoicesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const invoices = await invoicesService.getInvoices(organizationId, page, limit, query);

    return c.json(invoices, 200);
  });

  app.openapi(getInvoiceRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_READ);
    const params = c.req.valid('param');
    const invoiceId = requireParam(params, 'invoiceId');

    const inv = await invoicesService.getInvoice(organizationId, invoiceId);

    return c.json(inv, 200);
  });

  app.openapi(updateInvoiceRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_UPDATE);
    const params = c.req.valid('param');
    const invoiceId = requireParam(params, 'invoiceId');
    const input = c.req.valid('json');

    const inv = await invoicesService.updateInvoice(organizationId, invoiceId, input);

    return c.json(inv, 200);
  });

  app.openapi(deleteInvoiceRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_DELETE);
    const params = c.req.valid('param');
    const invoiceId = requireParam(params, 'invoiceId');
    await invoicesService.deleteInvoice(organizationId, invoiceId);
    createAuditLoggerForContext(db, c).logDelete('invoice', invoiceId, {});
    return c.body(null, 204);
  });

  app.openapi(issueInvoiceRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_ISSUE);
    const params = c.req.valid('param');
    const invoiceId = requireParam(params, 'invoiceId');

    const inv = await invoicesService.issueInvoice(organizationId, invoiceId);

    createAuditLoggerForContext(db, c).log({
      action: 'update',
      entityType: 'invoice',
      entityId: inv.id,
      metadata: { action: 'issued', invoiceNumber: inv.invoiceNumber },
    });

    return c.json(inv, 200);
  });

  app.openapi(cancelInvoiceRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_CANCEL);
    const params = c.req.valid('param');
    const invoiceId = requireParam(params, 'invoiceId');

    const inv = await invoicesService.cancelInvoice(organizationId, invoiceId);

    createAuditLoggerForContext(db, c).log({
      action: 'update',
      entityType: 'invoice',
      entityId: inv.id,
      metadata: { action: 'cancelled', invoiceNumber: inv.invoiceNumber },
    });

    return c.json(inv, 200);
  });

  app.openapi(addPaymentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PAYMENTS_CREATE);
    const userId = c.get('user')?.id;
    const params = c.req.valid('param');
    const invoiceId = requireParam(params, 'invoiceId');
    const input = c.req.valid('json');

    const pmt = await invoicesService.addPayment(organizationId, invoiceId, input);

    createAuditLoggerForContext(db, c).logCreate('payment', pmt.id, {
      invoiceId,
      amount: pmt.amount,
      paymentMethod: pmt.paymentMethod,
    });

    if (userId) {
      const inv = await invoicesService.getInvoice(organizationId, invoiceId);
      triggerPaymentReceivedNotification(db, userId, organizationId, {
        paymentId: pmt.id,
        amount: pmt.amount,
        invoiceId,
        invoiceNumber: inv.invoiceNumber,
      }).catch(() => {});
    }

    return c.json(pmt, 201);
  });

  app.openapi(deletePaymentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PAYMENTS_DELETE);
    const params = c.req.valid('param');
    const invoiceId = requireParam(params, 'invoiceId');
    const paymentId = requireParam(params, 'paymentId');

    await invoicesService.deletePayment(organizationId, invoiceId, paymentId);

    createAuditLoggerForContext(db, c).logDelete('payment', paymentId, { invoiceId });

    return c.body(null, 204);
  });

  return app;
};
