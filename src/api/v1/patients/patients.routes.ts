import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { triggerFirstPatientNotification } from '../../../lib/notification-triggers';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import {
  getSubscriptionCache,
  requireParam,
  withOrganizationAndPermission,
} from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  createPatientRoute,
  deletePatientRoute,
  getPatientDentistsRoute,
  getPatientRoute,
  getPatientsRoute,
  getPatientsSummaryRoute,
  getToothHistoryRoute,
  regenerateLinkRoute,
  restorePatientRoute,
  updatePatientRoute,
} from './patients.openapi';
import { PatientsService } from './patients.service';

export const patientsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const patientsService = new PatientsService(db);

  app.use('*', requireAuth);

  app.openapi(createPatientRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_CREATE);
    const userId = c.get('user')?.id;
    const subscriptionCache = getSubscriptionCache(c);
    const input = c.req.valid('json');

    const patient = await patientsService.createPatient(organizationId, input, subscriptionCache);

    if (userId) {
      triggerFirstPatientNotification(db, userId, organizationId).catch(() => {});
    }

    return c.json(patient, 201);
  });

  app.openapi(getPatientsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const patients = await patientsService.getPatients(organizationId, page, limit, query);

    return c.json(patients, 200);
  });

  app.openapi(getPatientsSummaryRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const patients = await patientsService.getPatientsSummary(organizationId, page, limit, query);

    return c.json(patients, 200);
  });

  app.openapi(getPatientRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_READ);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');

    const patient = await patientsService.getPatient(organizationId, patientId);

    return c.json(patient, 200);
  });

  app.openapi(updatePatientRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_UPDATE);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');
    const input = c.req.valid('json');

    const patient = await patientsService.updatePatient(organizationId, patientId, input);

    return c.json(patient, 200);
  });

  app.openapi(deletePatientRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_DELETE);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');

    await patientsService.deletePatient(organizationId, patientId);

    return c.body(null, 204);
  });

  app.openapi(restorePatientRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_UPDATE);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');

    const restoredPatient = await patientsService.restorePatient(organizationId, patientId);

    return c.json(restoredPatient, 200);
  });

  app.openapi(getToothHistoryRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_READ);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');
    const query = c.req.valid('query');

    const toothHistory = await patientsService.getToothHistory(organizationId, patientId, query);

    return c.json(toothHistory, 200);
  });

  app.openapi(getPatientDentistsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_READ);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');

    const dentists = await patientsService.getPatientDentists(organizationId, patientId);

    return c.json(dentists, 200);
  });

  app.openapi(regenerateLinkRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_UPDATE);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');

    const result = await patientsService.regenerateLink(organizationId, patientId);

    return c.json(result, 200);
  });

  return app;
};
