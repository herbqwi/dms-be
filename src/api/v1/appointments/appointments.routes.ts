import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { triggerAppointmentAssignedNotification } from '../../../lib/notification-triggers';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import {
  getSubscriptionCache,
  requireParam,
  withOrganizationAndPermission,
} from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  checkConflictRoute,
  createAppointmentRoute,
  deleteAppointmentRoute,
  getAppointmentRoute,
  getAppointmentsRoute,
  updateAppointmentRoute,
} from './appointments.openapi';
import { AppointmentsService } from './appointments.service';

export const appointmentsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const appointmentsService = new AppointmentsService(db);

  app.use('*', requireAuth);

  app.openapi(createAppointmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.APPOINTMENTS_CREATE);
    const userId = c.get('user')?.id;
    const userName = c.get('user')?.name ?? 'Someone';
    const subscriptionCache = getSubscriptionCache(c);
    const input = c.req.valid('json');

    const appointment = await appointmentsService.createAppointment(
      organizationId,
      input,
      subscriptionCache
    );

    if (userId && appointment.patient) {
      triggerAppointmentAssignedNotification(db, userId, organizationId, input.dentistId, {
        appointmentId: appointment.id,
        patientFirstName: appointment.patient.firstName,
        patientLastName: appointment.patient.lastName,
        assignedByUserName: userName,
      }).catch(() => {});
    }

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

  app.openapi(checkConflictRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.APPOINTMENTS_READ);
    const input = c.req.valid('json');

    await appointmentsService.checkConflicts(organizationId, input);

    return c.json({ hasConflict: false }, 200);
  });

  return app;
};
