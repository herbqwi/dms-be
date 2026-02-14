import { eq } from 'drizzle-orm';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { patient, visit } from '../../../db/schema';
import { ForbiddenException } from '../../../lib/exceptions';
import { triggerVisitAssignedNotification } from '../../../lib/notification-triggers';
import { canAccess } from '../../../lib/rbac';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import {
  requireParam,
  withOrganizationAndAnyPermission,
  withOrganizationAndPermission,
} from '../../../lib/route-helpers';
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

const VISIT_READ_PERMISSIONS = [PERMISSIONS.MY_VISITS_READ, PERMISSIONS.OTHER_VISITS_READ];
const VISIT_CREATE_PERMISSIONS = [PERMISSIONS.MY_VISITS_CREATE, PERMISSIONS.OTHER_VISITS_CREATE];
const VISIT_UPDATE_PERMISSIONS = [PERMISSIONS.MY_VISITS_UPDATE, PERMISSIONS.OTHER_VISITS_UPDATE];
const VISIT_DELETE_PERMISSIONS = [PERMISSIONS.MY_VISITS_DELETE, PERMISSIONS.OTHER_VISITS_DELETE];

function enforceVisitScope(
  c: import('hono').Context,
  action: 'read' | 'create' | 'update' | 'delete',
  targetDentistId?: string | null
): void {
  const myPerm = PERMISSIONS[`MY_VISITS_${action.toUpperCase()}` as keyof typeof PERMISSIONS];
  const otherPerm = PERMISSIONS[`OTHER_VISITS_${action.toUpperCase()}` as keyof typeof PERMISSIONS];
  const hasOther = canAccess(c, otherPerm);
  if (hasOther) return;

  const hasMy = canAccess(c, myPerm);
  if (!hasMy) {
    throw new ForbiddenException(`Missing required permission for visits ${action}`);
  }

  const userDentistId = c.get('dentistId') as string | null;
  if (!userDentistId) {
    throw new ForbiddenException('No dentist profile linked — cannot access own visits');
  }

  if (targetDentistId && targetDentistId !== userDentistId) {
    throw new ForbiddenException('You can only access your own visits');
  }
}

function resolveVisitScopeDentistId(
  c: import('hono').Context,
  requestedDentistId?: string | null
): string | undefined {
  const hasOtherRead = canAccess(c, PERMISSIONS.OTHER_VISITS_READ);
  if (hasOtherRead) return requestedDentistId ?? undefined;

  const userDentistId = c.get('dentistId') as string | null;
  if (!userDentistId) {
    throw new ForbiddenException('No dentist profile linked — cannot access own visits');
  }
  return userDentistId;
}

export const visitsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const visitsService = new VisitsService(db);

  app.use('*', requireAuth);

  app.openapi(createVisitRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_CREATE_PERMISSIONS);
    const userId = c.get('user')?.id;
    const userName = c.get('user')?.name ?? '';
    const input = c.req.valid('json');
    enforceVisitScope(c, 'create', input.dentistId);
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
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_READ_PERMISSIONS);
    const filters = c.req.valid('query');
    filters.dentistId = resolveVisitScopeDentistId(c, filters.dentistId);
    const result = await visitsService.getVisits(organizationId, filters);
    return c.json(result, 200);
  });

  app.openapi(getVisitsByDateRangeRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_READ_PERMISSIONS);
    const query = c.req.valid('query');
    const scopedDentistId = resolveVisitScopeDentistId(c, query.dentistId);
    const result = await visitsService.getVisitsByDateRange(organizationId, {
      ...query,
      dentistId: scopedDentistId,
    });
    return c.json(result, 200);
  });

  app.openapi(getVisitsByDateRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_READ_PERMISSIONS);
    const query = c.req.valid('query');
    const scopedDentistId = resolveVisitScopeDentistId(c, query.dentistId);
    const result = await visitsService.getVisitsByDate(organizationId, {
      ...query,
      dentistId: scopedDentistId,
    });
    return c.json(result, 200);
  });

  app.openapi(syncVisitInvoicesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.INVOICES_CREATE);
    const input = c.req.valid('json');
    const result = await visitsService.syncVisitInvoices(organizationId, input);
    return c.json(result, 200);
  });

  app.openapi(getVisitRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_READ_PERMISSIONS);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const result = await visitsService.getVisitById(organizationId, visitId);
    enforceVisitScope(c, 'read', result.dentistId);
    return c.json(result, 200);
  });

  app.openapi(updateVisitRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_UPDATE_PERMISSIONS);
    const userId = c.get('user')?.id;
    const userName = c.get('user')?.name ?? '';
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const input = c.req.valid('json');

    let previousDentistId: string | null = null;
    const [existing] = await db
      .select({ dentistId: visit.dentistId })
      .from(visit)
      .where(eq(visit.id, visitId))
      .limit(1);
    previousDentistId = existing?.dentistId ?? null;

    enforceVisitScope(c, 'update', previousDentistId);
    if (input.dentistId && input.dentistId !== previousDentistId) {
      enforceVisitScope(c, 'update', input.dentistId);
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
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_DELETE_PERMISSIONS);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const existingVisit = await visitsService.getVisitById(organizationId, visitId);
    enforceVisitScope(c, 'delete', existingVisit.dentistId);
    await visitsService.deleteVisit(organizationId, visitId);
    return c.json({ success: true as const }, 200);
  });

  app.openapi(addToothTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_UPDATE_PERMISSIONS);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const input = c.req.valid('json');
    const existingVisit = await visitsService.getVisitById(organizationId, visitId);
    enforceVisitScope(c, 'update', existingVisit.dentistId);
    const result = await visitsService.addToothTreatment(organizationId, visitId, input);
    return c.json(result, 201);
  });

  app.openapi(updateToothTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_UPDATE_PERMISSIONS);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const toothTreatmentId = requireParam(params, 'toothTreatmentId');
    const input = c.req.valid('json');
    const existingVisit = await visitsService.getVisitById(organizationId, visitId);
    enforceVisitScope(c, 'update', existingVisit.dentistId);
    const result = await visitsService.updateToothTreatment(
      organizationId,
      visitId,
      toothTreatmentId,
      input
    );
    return c.json(result, 200);
  });

  app.openapi(removeToothTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_UPDATE_PERMISSIONS);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const toothTreatmentId = requireParam(params, 'toothTreatmentId');
    const existingVisit = await visitsService.getVisitById(organizationId, visitId);
    enforceVisitScope(c, 'update', existingVisit.dentistId);
    await visitsService.removeToothTreatment(organizationId, visitId, toothTreatmentId);
    return c.json({ success: true as const }, 200);
  });

  app.openapi(getToothHistoryRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_READ_PERMISSIONS);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');
    const result = await visitsService.getToothHistory(organizationId, patientId);
    return c.json(result, 200);
  });

  app.openapi(addVisitStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_UPDATE_PERMISSIONS);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const input = c.req.valid('json');
    const existingVisit = await visitsService.getVisitById(organizationId, visitId);
    enforceVisitScope(c, 'update', existingVisit.dentistId);
    const result = await visitsService.addStockItem(organizationId, visitId, input);
    return c.json(result, 201);
  });

  app.openapi(updateVisitStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_UPDATE_PERMISSIONS);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const visitStockItemId = requireParam(params, 'visitStockItemId');
    const input = c.req.valid('json');
    const existingVisit = await visitsService.getVisitById(organizationId, visitId);
    enforceVisitScope(c, 'update', existingVisit.dentistId);
    const result = await visitsService.updateStockItem(
      organizationId,
      visitId,
      visitStockItemId,
      input
    );
    return c.json(result, 200);
  });

  app.openapi(removeVisitStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_UPDATE_PERMISSIONS);
    const params = c.req.valid('param');
    const visitId = requireParam(params, 'visitId');
    const visitStockItemId = requireParam(params, 'visitStockItemId');
    const existingVisit = await visitsService.getVisitById(organizationId, visitId);
    enforceVisitScope(c, 'update', existingVisit.dentistId);
    await visitsService.removeStockItem(organizationId, visitId, visitStockItemId);
    return c.json({ success: true as const }, 200);
  });

  app.openapi(batchSyncRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, VISIT_UPDATE_PERMISSIONS);
    const input = c.req.valid('json');
    const result = await visitsService.batchSync(organizationId, input);
    return c.json(result, 200);
  });

  return app;
};
