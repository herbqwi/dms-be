import { eq } from 'drizzle-orm';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { patient, visit } from '../../../db/schema';
import { triggerVisitAssignedNotification } from '../../../lib/notification-triggers';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  addToothTreatmentRoute,
  addVisitStockItemRoute,
  batchSyncRoute,
  createVisitRoute,
  deleteVisitRoute,
  getToothHistoryRoute,
  getVisitRoute,
  getVisitsByDateRangeRoute,
  getVisitsByDateRoute,
  getVisitsRoute,
  removeToothTreatmentRoute,
  removeVisitStockItemRoute,
  syncVisitInvoicesRoute,
  updateToothTreatmentRoute,
  updateVisitRoute,
  updateVisitStockItemRoute,
} from './visits.openapi';
import { VisitsService } from './visits.service';

export const visitsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const visitsService = new VisitsService(db);

  app.use('*', requireAuth);

  app.openapi(createVisitRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_CREATE);
    const userId = c.get('user')?.id;
    const userName = c.get('user')?.name ?? '';
    const input = c.req.valid('json');
    const result = await visitsService.createVisit(organizationId, input);

    if (userId && input.dentistId) {
      const [patientRow] = await db
        .select({ firstName: patient.firstName, lastName: patient.lastName })
        .from(patient)
        .where(eq(patient.id, input.patientId))
        .limit(1);

      if (patientRow) {
        triggerVisitAssignedNotification(db, userId, organizationId, input.dentistId, {
          visitId: result.id,
          patientFirstName: patientRow.firstName,
          patientLastName: patientRow.lastName,
          assignedByUserName: userName,
        });
      }
    }

    return c.json(result, 201);
  });

  app.openapi(getVisitsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_READ);
    const { patientId, status } = c.req.valid('query');
    const result = await visitsService.getVisits(organizationId, patientId, status);
    return c.json(result, 200);
  });

  app.openapi(getVisitsByDateRangeRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_READ);
    const query = c.req.valid('query');
    const result = await visitsService.getVisitsByDateRange(organizationId, query);
    return c.json(result, 200);
  });

  app.openapi(getVisitsByDateRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_READ);
    const query = c.req.valid('query');
    const result = await visitsService.getVisitsByDate(organizationId, query);
    return c.json(result, 200);
  });

  app.openapi(syncVisitInvoicesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_CREATE);
    const input = c.req.valid('json');
    const result = await visitsService.syncVisitInvoices(organizationId, input);
    return c.json(result, 200);
  });

  app.openapi(getVisitRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_READ);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const result = await visitsService.getVisitById(organizationId, visitId);
    return c.json(result, 200);
  });

  app.openapi(updateVisitRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_UPDATE);
    const userId = c.get('user')?.id;
    const userName = c.get('user')?.name ?? '';
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const input = c.req.valid('json');

    let previousDentistId: string | null = null;
    if (input.dentistId) {
      const [existing] = await db
        .select({ dentistId: visit.dentistId })
        .from(visit)
        .where(eq(visit.id, visitId))
        .limit(1);
      previousDentistId = existing?.dentistId ?? null;
    }

    const result = await visitsService.updateVisit(organizationId, visitId, input);

    if (userId && input.dentistId && input.dentistId !== previousDentistId) {
      const [patientRow] = await db
        .select({ firstName: patient.firstName, lastName: patient.lastName })
        .from(patient)
        .where(eq(patient.id, result.patientId))
        .limit(1);

      if (patientRow) {
        triggerVisitAssignedNotification(db, userId, organizationId, input.dentistId, {
          visitId: result.id,
          patientFirstName: patientRow.firstName,
          patientLastName: patientRow.lastName,
          assignedByUserName: userName,
        });
      }
    }

    return c.json(result, 200);
  });

  app.openapi(deleteVisitRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_DELETE);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    await visitsService.deleteVisit(organizationId, visitId);
    return c.json({ success: true as const }, 200);
  });

  app.openapi(addToothTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_UPDATE);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const input = c.req.valid('json');
    const result = await visitsService.addToothTreatment(organizationId, visitId, input);
    return c.json(result, 201);
  });

  app.openapi(updateToothTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_UPDATE);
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
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_UPDATE);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const toothTreatmentId = requireParam(params, 'toothTreatmentId');
    await visitsService.removeToothTreatment(organizationId, visitId, toothTreatmentId);
    return c.json({ success: true as const }, 200);
  });

  app.openapi(getToothHistoryRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_READ);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');
    const result = await visitsService.getToothHistory(organizationId, patientId);
    return c.json(result, 200);
  });

  app.openapi(addVisitStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_UPDATE);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const input = c.req.valid('json');
    const result = await visitsService.addStockItem(organizationId, visitId, input);
    return c.json(result, 201);
  });

  app.openapi(updateVisitStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_UPDATE);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const visitStockItemId = requireParam(params, 'visitStockItemId');
    const input = c.req.valid('json');
    const result = await visitsService.updateStockItem(
      organizationId,
      visitId,
      visitStockItemId,
      input
    );
    return c.json(result, 200);
  });

  app.openapi(removeVisitStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_UPDATE);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const visitStockItemId = requireParam(params, 'visitStockItemId');
    await visitsService.removeStockItem(organizationId, visitId, visitStockItemId);
    return c.json({ success: true as const }, 200);
  });

  app.openapi(batchSyncRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.VISITS_UPDATE);
    const input = c.req.valid('json');
    const result = await visitsService.batchSync(organizationId, input);
    return c.json(result, 200);
  });

  return app;
};
