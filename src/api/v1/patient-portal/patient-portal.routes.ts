import type { Database } from '../../../db';
import { UnauthorizedException } from '../../../lib/exceptions';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireAuth } from '../../../middlewares/auth';
import {
  getMyClinicsRoute,
  getMyNotificationsRoute,
  getMyProfileRoute,
  getMyVisitsRoute,
  linkPatientRoute,
} from './patient-portal.openapi';
import { PatientPortalService } from './patient-portal.service';

export const patientPortalRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const service = new PatientPortalService(db);

  app.use('*', requireAuth);

  app.openapi(linkPatientRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) throw new UnauthorizedException();

    const body = c.req.valid('json');
    const result = await service.linkPatient(userId, body);

    return c.json(result, 200);
  });

  app.openapi(getMyVisitsRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) throw new UnauthorizedException();

    const query = c.req.valid('query');
    const result = await service.getMyVisits(userId, query);

    return c.json(result, 200);
  });

  app.openapi(getMyClinicsRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) throw new UnauthorizedException();

    const result = await service.getMyClinics(userId);

    return c.json(result, 200);
  });

  app.openapi(getMyNotificationsRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) throw new UnauthorizedException();

    const query = c.req.valid('query');
    const result = await service.getMyNotifications(userId, query);

    return c.json(result, 200);
  });

  app.openapi(getMyProfileRoute, async (c) => {
    const userId = c.get('user')?.id;
    if (!userId) throw new UnauthorizedException();

    const result = await service.getMyProfile(userId);

    return c.json(result, 200);
  });

  return app;
};
