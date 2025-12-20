import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  createPatientRoute,
  deletePatientRoute,
  getPatientRoute,
  getPatientsRoute,
  getPatientsSummaryRoute,
  updatePatientRoute,
} from './patients.openapi';
import { PatientsService } from './patients.service';

export const patientsRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const patientsService = new PatientsService(db);

  app.use('*', requireAuth);

  app.openapi(createPatientRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const subscriptionCache = c.get('subscriptionCache');
    const input = c.req.valid('json');

    const patient = await patientsService.createPatient(
      activeOrganizationId,
      input,
      subscriptionCache
    );

    return c.json(patient, 201);
  });

  app.openapi(getPatientsRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { page, limit, ...query } = c.req.valid('query');

    const patients = await patientsService.getPatients(activeOrganizationId, page, limit, query);

    return c.json(patients, 200);
  });

  app.openapi(getPatientsSummaryRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { page, limit, ...query } = c.req.valid('query');

    const patients = await patientsService.getPatientsSummary(
      activeOrganizationId,
      page,
      limit,
      query
    );

    return c.json(patients, 200);
  });

  app.openapi(getPatientRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { patientId } = c.req.valid('param');

    const patient = await patientsService.getPatient(activeOrganizationId, patientId!);

    return c.json(patient, 200);
  });

  app.openapi(updatePatientRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { patientId } = c.req.valid('param');
    const input = c.req.valid('json');

    const patient = await patientsService.updatePatient(activeOrganizationId, patientId!, input);

    return c.json(patient, 200);
  });

  app.openapi(deletePatientRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { patientId } = c.req.valid('param');

    await patientsService.deletePatient(activeOrganizationId, patientId!);

    return c.body(null, 204);
  });

  return app;
};
