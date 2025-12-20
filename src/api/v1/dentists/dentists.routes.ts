import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  createDentistRoute,
  deleteDentistRoute,
  getDentistRoute,
  getDentistScheduleRoute,
  getDentistsRoute,
  getDentistsSummaryRoute,
  updateDentistRoute,
} from './dentists.openapi';
import { DentistsService } from './dentists.service';

export const dentistsRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const dentistsService = new DentistsService(db);

  app.use('*', requireAuth);

  app.openapi(createDentistRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const subscriptionCache = c.get('subscriptionCache');
    const input = c.req.valid('json');

    const dentist = await dentistsService.createDentist(
      activeOrganizationId,
      input,
      subscriptionCache
    );

    return c.json(dentist, 201);
  });

  app.openapi(getDentistsRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { page, limit, ...query } = c.req.valid('query');

    const dentists = await dentistsService.getDentists(activeOrganizationId, page, limit, query);

    return c.json(dentists, 200);
  });

  app.openapi(getDentistsSummaryRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { page, limit, ...query } = c.req.valid('query');

    const dentists = await dentistsService.getDentistsSummary(
      activeOrganizationId,
      page,
      limit,
      query
    );

    return c.json(dentists, 200);
  });

  app.openapi(getDentistRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { dentistId } = c.req.valid('param');

    const dentist = await dentistsService.getDentist(activeOrganizationId, dentistId!);

    return c.json(dentist, 200);
  });

  app.openapi(getDentistScheduleRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { dentistId } = c.req.valid('param');
    const { startDate, endDate } = c.req.valid('query');

    const schedule = await dentistsService.getDentistSchedule(
      activeOrganizationId,
      dentistId!,
      startDate,
      endDate
    );

    return c.json(schedule, 200);
  });

  app.openapi(updateDentistRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { dentistId } = c.req.valid('param');
    const input = c.req.valid('json');

    const dentist = await dentistsService.updateDentist(activeOrganizationId, dentistId!, input);

    return c.json(dentist, 200);
  });

  app.openapi(deleteDentistRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { dentistId } = c.req.valid('param');

    await dentistsService.deleteDentist(activeOrganizationId, dentistId!);

    return c.body(null, 204);
  });

  return app;
};
