import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  addToothTreatmentRoute,
  createVisitRoute,
  deleteVisitRoute,
  getToothHistoryRoute,
  getVisitRoute,
  getVisitsRoute,
  removeToothTreatmentRoute,
  syncVisitInvoicesRoute,
  updateToothTreatmentRoute,
  updateVisitRoute,
} from './visits.openapi';
import { VisitsService } from './visits.service';

export const visitsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const visitsService = new VisitsService(db);

  app.use('*', requireAuth);

  app.openapi(createVisitRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_CREATE
    );
    const input = c.req.valid('json');
    const result = await visitsService.createVisit(organizationId, input);
    return c.json(result, 201);
  });

  app.openapi(getVisitsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_READ
    );
    const { patientId, status } = c.req.valid('query');
    const result = await visitsService.getVisits(organizationId, patientId, status);
    return c.json(result, 200);
  });

  app.openapi(syncVisitInvoicesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.INVOICES_CREATE
    );
    const input = c.req.valid('json');
    const result = await visitsService.syncVisitInvoices(organizationId, input);
    return c.json(result, 200);
  });

  app.openapi(getVisitRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_READ
    );
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const result = await visitsService.getVisitById(organizationId, visitId);
    return c.json(result, 200);
  });

  app.openapi(updateVisitRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_UPDATE
    );
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const input = c.req.valid('json');
    const result = await visitsService.updateVisit(organizationId, visitId, input);
    return c.json(result, 200);
  });

  app.openapi(deleteVisitRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_DELETE
    );
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    await visitsService.deleteVisit(organizationId, visitId);
    return c.json({ success: true as const }, 200);
  });

  app.openapi(addToothTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_UPDATE
    );
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const input = c.req.valid('json');
    const result = await visitsService.addToothTreatment(organizationId, visitId, input);
    return c.json(result, 201);
  });

  app.openapi(updateToothTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_UPDATE
    );
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const toothTreatmentId = requireParam(params, 'toothTreatmentId');
    const input = c.req.valid('json');
    const result = await visitsService.updateToothTreatment(
      organizationId,
      visitId,
      toothTreatmentId,
      input
    );
    return c.json(result, 200);
  });

  app.openapi(removeToothTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_UPDATE
    );
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const toothTreatmentId = requireParam(params, 'toothTreatmentId');
    await visitsService.removeToothTreatment(organizationId, visitId, toothTreatmentId);
    return c.json({ success: true as const }, 200);
  });

  app.openapi(getToothHistoryRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(
      c,
      PERMISSIONS.TREATMENT_PLANS_READ
    );
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');
    const result = await visitsService.getToothHistory(organizationId, patientId);
    return c.json(result, 200);
  });

  return app;
};
