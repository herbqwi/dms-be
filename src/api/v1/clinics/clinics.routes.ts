import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  createClinicRoute,
  deleteClinicRoute,
  getClinicRoute,
  getClinicsRoute,
  updateClinicRoute,
} from './clinics.openapi';
import { ClinicsService } from './clinics.service';
import { getActiveClinicRoute, switchClinicRoute } from './clinics-switch.openapi';
import { ClinicSwitchService } from './clinics-switch.service';

export const clinicsRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const clinicsService = new ClinicsService(db);
  const clinicSwitchService = new ClinicSwitchService(db, clinicsService);

  app.use('*', requireAuth);

  app.openapi(createClinicRoute, async (c) => {
    const body = c.req.valid('json');
    const user = c.get('user');
    const session = c.get('session');
    const clinic = await clinicsService.createClinic(user!.id, body);
    await clinicSwitchService.switchClinic(session!.id, user!.id, clinic.id);
    return c.json(clinic, 201);
  });

  app.openapi(getClinicsRoute, async (c) => {
    const user = c.get('user');
    const { page, limit } = c.req.valid('query');
    const result = await clinicsService.getClinics(user!.id, page, limit);
    return c.json(result, 200);
  });

  app.openapi(switchClinicRoute, async (c) => {
    const user = c.get('user');
    const session = c.get('session');
    const { clinicId } = c.req.valid('json');
    const clinic = await clinicSwitchService.switchClinic(session!.id, user!.id, clinicId);
    return c.json(clinic, 200);
  });

  app.openapi(getActiveClinicRoute, async (c) => {
    const user = c.get('user');
    const session = c.get('session');
    const clinic = await clinicSwitchService.getActiveClinic(session!.id, user!.id);
    return c.json(clinic, 200);
  });

  app.openapi(getClinicRoute, async (c) => {
    const user = c.get('user');
    const { id } = c.req.valid('param');
    const clinic = await clinicsService.getClinic(user!.id, id);
    return c.json(clinic, 200);
  });

  app.openapi(updateClinicRoute, async (c) => {
    const user = c.get('user');
    const { id } = c.req.valid('param');
    const body = c.req.valid('json');
    const clinic = await clinicsService.updateClinic(user!.id, id, body);
    return c.json(clinic, 200);
  });

  app.openapi(deleteClinicRoute, async (c) => {
    const user = c.get('user');
    const { id } = c.req.valid('param');
    await clinicsService.deleteClinic(user!.id, id);
    return c.body(null, 204);
  });

  return app;
};
