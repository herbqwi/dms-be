import { OpenAPIHono } from '@hono/zod-openapi';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import {
  getSubscriptionCache,
  requireParam,
  withOrganizationAndPermission,
} from '../../../lib/route-helpers';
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
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_CREATE);
    const subscriptionCache = getSubscriptionCache(c);
    const input = c.req.valid('json');

    const dentist = await dentistsService.createDentist(organizationId, input, subscriptionCache);

    return c.json(dentist, 201);
  });

  app.openapi(getDentistsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const dentists = await dentistsService.getDentists(organizationId, page, limit, query);

    return c.json(dentists, 200);
  });

  app.openapi(getDentistsSummaryRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const dentists = await dentistsService.getDentistsSummary(organizationId, page, limit, query);

    return c.json(dentists, 200);
  });

  app.openapi(getDentistRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_READ);
    const params = c.req.valid('param');
    const dentistId = requireParam(params, 'dentistId');

    const dentist = await dentistsService.getDentist(organizationId, dentistId);

    return c.json(dentist, 200);
  });

  app.openapi(getDentistScheduleRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_READ);
    const params = c.req.valid('param');
    const dentistId = requireParam(params, 'dentistId');
    const { startDate, endDate } = c.req.valid('query');

    const schedule = await dentistsService.getDentistSchedule(
      organizationId,
      dentistId,
      startDate,
      endDate
    );

    return c.json(schedule, 200);
  });

  app.openapi(updateDentistRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_UPDATE);
    const params = c.req.valid('param');
    const dentistId = requireParam(params, 'dentistId');
    const input = c.req.valid('json');

    const dentist = await dentistsService.updateDentist(organizationId, dentistId, input);

    return c.json(dentist, 200);
  });

  app.openapi(deleteDentistRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_DELETE);
    const params = c.req.valid('param');
    const dentistId = requireParam(params, 'dentistId');

    await dentistsService.deleteDentist(organizationId, dentistId);

    return c.body(null, 204);
  });

  return app;
};
