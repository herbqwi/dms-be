import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  addPaymentRoute,
  cancelInvoiceRoute,
  createInvoiceRoute,
  deletePaymentRoute,
  getInvoiceRoute,
  getInvoicesRoute,
  issueInvoiceRoute,
  updateInvoiceRoute,
} from './invoices.openapi';
import { InvoicesService } from './invoices.service';

export const invoicesRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const invoicesService = new InvoicesService(db);

  app.use('*', requireAuth);

  app.openapi(createInvoiceRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const input = c.req.valid('json');

    const inv = await invoicesService.createInvoice(activeOrganizationId, input);

    return c.json(inv, 201);
  });

  app.openapi(getInvoicesRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { page, limit, ...query } = c.req.valid('query');

    const invoices = await invoicesService.getInvoices(activeOrganizationId, page, limit, query);

    return c.json(invoices, 200);
  });

  app.openapi(getInvoiceRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { invoiceId } = c.req.valid('param');

    const inv = await invoicesService.getInvoice(activeOrganizationId, invoiceId!);

    return c.json(inv, 200);
  });

  app.openapi(updateInvoiceRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { invoiceId } = c.req.valid('param');
    const input = c.req.valid('json');

    const inv = await invoicesService.updateInvoice(activeOrganizationId, invoiceId!, input);

    return c.json(inv, 200);
  });

  app.openapi(issueInvoiceRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { invoiceId } = c.req.valid('param');

    const inv = await invoicesService.issueInvoice(activeOrganizationId, invoiceId!);

    return c.json(inv, 200);
  });

  app.openapi(cancelInvoiceRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { invoiceId } = c.req.valid('param');

    const inv = await invoicesService.cancelInvoice(activeOrganizationId, invoiceId!);

    return c.json(inv, 200);
  });

  app.openapi(addPaymentRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { invoiceId } = c.req.valid('param');
    const input = c.req.valid('json');

    const pmt = await invoicesService.addPayment(activeOrganizationId, invoiceId!, input);

    return c.json(pmt, 201);
  });

  app.openapi(deletePaymentRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { invoiceId, paymentId } = c.req.valid('param');

    await invoicesService.deletePayment(activeOrganizationId, invoiceId!, paymentId!);

    return c.body(null, 204);
  });

  return app;
};
