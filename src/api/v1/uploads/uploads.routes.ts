import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { ensureOrganizationAccess } from '../../../lib/access-control';
import { BadRequestException } from '../../../lib/exceptions';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  deleteFileRoute,
  getPresignedUploadUrlRoute,
  getStorageConfigRoute,
  uploadImageRoute,
} from './uploads.openapi';
import { UploadsService } from './uploads.service';

export const uploadsRoutes = (_db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const uploadsService = new UploadsService();

  app.use('*', requireAuth);

  app.openapi(getStorageConfigRoute, async (c) => {
    const config = uploadsService.getStorageConfig();
    return c.json(config, 200);
  });

  app.openapi(uploadImageRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const query = c.req.valid('query');
    const formData = await c.req.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof File)) {
      throw new BadRequestException('No file provided');
    }

    const result = await uploadsService.uploadImage(organizationId, file, query);

    return c.json(result, 201);
  });

  app.openapi(getPresignedUploadUrlRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const input = c.req.valid('json');
    const result = await uploadsService.getPresignedUploadUrl(organizationId, input);

    return c.json(result, 200);
  });

  app.openapi(deleteFileRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const organizationId = ensureOrganizationAccess(activeOrganizationId);

    const { key } = c.req.valid('json');
    await uploadsService.deleteFile(organizationId, key);

    return c.body(null, 204);
  });

  return app;
};
