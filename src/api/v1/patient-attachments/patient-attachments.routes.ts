import { OpenAPIHono } from '@hono/zod-openapi';

import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  createPatientAttachmentRoute,
  deletePatientAttachmentRoute,
  getPatientAttachmentRoute,
  getPatientAttachmentsRoute,
  updatePatientAttachmentRoute,
} from './patient-attachments.openapi';
import { PatientAttachmentsService } from './patient-attachments.service';

export const patientAttachmentsRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const attachmentsService = new PatientAttachmentsService(db);

  app.use('*', requireAuth);

  app.openapi(createPatientAttachmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.UPLOADS_CREATE);
    const input = c.req.valid('json');

    const attachment = await attachmentsService.createAttachment(organizationId, input);

    return c.json(attachment, 201);
  });

  app.openapi(getPatientAttachmentsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const attachments = await attachmentsService.getAttachments(
      organizationId,
      page,
      limit,
      query
    );

    return c.json(attachments, 200);
  });

  app.openapi(getPatientAttachmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_READ);
    const params = c.req.valid('param');
    const attachmentId = requireParam(params, 'attachmentId');

    const attachment = await attachmentsService.getAttachment(organizationId, attachmentId);

    return c.json(attachment, 200);
  });

  app.openapi(updatePatientAttachmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.PATIENTS_UPDATE);
    const params = c.req.valid('param');
    const attachmentId = requireParam(params, 'attachmentId');
    const input = c.req.valid('json');

    const attachment = await attachmentsService.updateAttachment(
      organizationId,
      attachmentId,
      input
    );

    return c.json(attachment, 200);
  });

  app.openapi(deletePatientAttachmentRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.UPLOADS_DELETE);
    const params = c.req.valid('param');
    const attachmentId = requireParam(params, 'attachmentId');

    await attachmentsService.deleteAttachment(organizationId, attachmentId);

    return c.body(null, 204);
  });

  return app;
};
