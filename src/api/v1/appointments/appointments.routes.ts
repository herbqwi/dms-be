import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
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
    const activeOrganizationId = c.get('activeOrganizationId');
    const subscriptionCache = c.get('subscriptionCache');
    const input = c.req.valid('json');

    const appointment = await appointmentsService.createAppointment(
      activeOrganizationId,
      input,
      subscriptionCache
    );

    return c.json(appointment, 201);
  });

  app.openapi(getAppointmentsRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { page, limit, ...query } = c.req.valid('query');

    const appointments = await appointmentsService.getAppointments(
      activeOrganizationId,
      page,
      limit,
      query
    );

    return c.json(appointments, 200);
  });

  app.openapi(getAppointmentRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { appointmentId } = c.req.valid('param');

    const appointment = await appointmentsService.getAppointment(
      activeOrganizationId,
      appointmentId!
    );

    return c.json(appointment, 200);
  });

  app.openapi(updateAppointmentRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { appointmentId } = c.req.valid('param');
    const input = c.req.valid('json');

    const appointment = await appointmentsService.updateAppointment(
      activeOrganizationId,
      appointmentId!,
      input
    );

    return c.json(appointment, 200);
  });

  app.openapi(deleteAppointmentRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { appointmentId } = c.req.valid('param');

    await appointmentsService.deleteAppointment(activeOrganizationId, appointmentId!);

    return c.body(null, 204);
  });

  return app;
};
