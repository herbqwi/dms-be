import { auth } from '../../../config/auth';
import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import {
  getSubscriptionCache,
  requireParam,
  withOrganizationAndPermission,
} from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  createDentistRoute,
  deleteDentistRoute,
  getDentistRoute,
  getDentistScheduleRoute,
  getDentistsRoute,
  getDentistsSummaryRoute,
  getEligibleMembersRoute,
  promoteMemberRoute,
  restoreDentistRoute,
  updateDentistRoute,
} from './dentists.openapi';
import { DentistsService } from './dentists.service';

export const dentistsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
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

  app.openapi(getEligibleMembersRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_READ);

    const members = await dentistsService.getEligibleMembers(organizationId);

    return c.json(members, 200);
  });

  app.openapi(promoteMemberRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_CREATE);
    const subscriptionCache = getSubscriptionCache(c);
    const { memberId } = c.req.valid('json');

    const dentist = await dentistsService.promoteMemberToDentist(
      organizationId,
      memberId,
      auth,
      subscriptionCache
    );

    return c.json(dentist, 201);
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

  app.openapi(restoreDentistRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.DENTISTS_UPDATE);
    const params = c.req.valid('param');
    const dentistId = requireParam(params, 'dentistId');

    const restoredDentist = await dentistsService.restoreDentist(organizationId, dentistId);

    return c.json(restoredDentist, 200);
  });

  return app;
};
