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
  createAppointmentRoute,
  deleteAppointmentRoute,
  getAppointmentRoute,
  getAppointmentsRoute,
  updateAppointmentRoute,
} from './appointments.openapi';
import { AppointmentsService } from './appointments.service';

export const appointmentsRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const appointmentsService = new AppointmentsService(db);

  app.use('*', requireAuth);

  app.openapi(createAppointmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.APPOINTMENTS_CREATE);
    const subscriptionCache = getSubscriptionCache(c);
    const input = c.req.valid('json');

    const appointment = await appointmentsService.createAppointment(
      organizationId,
      input,
      subscriptionCache
    );

    return c.json(appointment, 201);
  });

  app.openapi(getAppointmentsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.APPOINTMENTS_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const appointments = await appointmentsService.getAppointments(
      organizationId,
      page,
      limit,
      query
    );

    return c.json(appointments, 200);
  });

  app.openapi(getAppointmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.APPOINTMENTS_READ);
    const params = c.req.valid('param');
    const appointmentId = requireParam(params, 'appointmentId');

    const appointment = await appointmentsService.getAppointment(organizationId, appointmentId);

    return c.json(appointment, 200);
  });

  app.openapi(updateAppointmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.APPOINTMENTS_UPDATE);
    const params = c.req.valid('param');
    const appointmentId = requireParam(params, 'appointmentId');
    const input = c.req.valid('json');

    const appointment = await appointmentsService.updateAppointment(
      organizationId,
      appointmentId,
      input
    );

    return c.json(appointment, 200);
  });

  app.openapi(deleteAppointmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.APPOINTMENTS_DELETE);
    const params = c.req.valid('param');
    const appointmentId = requireParam(params, 'appointmentId');

    await appointmentsService.deleteAppointment(organizationId, appointmentId);

    return c.body(null, 204);
  });

  return app;
};
