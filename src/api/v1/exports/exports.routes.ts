import { PERMISSIONS } from '../../../config/constants';
import { logger } from '../../../config/logger';
import type { Database } from '../../../db';
import { ForbiddenException } from '../../../lib/exceptions';
import { triggerExportJobRunner } from '../../../lib/exports/runner';
import { canAccess } from '../../../lib/rbac';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  cancelExportJobRoute,
  createExportJobRoute,
  downloadExportJobRoute,
  getExportJobRoute,
  getExportJobsRoute,
} from './exports.openapi';
import type { ExportEntityType } from './exports.schema';
import { ExportsService } from './exports.service';

const getAllowedExportTypes = (c: Parameters<typeof canAccess>[0]): ExportEntityType[] => {
  const allowed: ExportEntityType[] = [];
  if (canAccess(c, PERMISSIONS.PAYMENTS_READ)) {
    allowed.push('payments');
  }
  if (canAccess(c, PERMISSIONS.INVOICES_READ)) {
    allowed.push('invoices');
  }
  return allowed;
};

const assertAnyExportReadPermission = (c: Parameters<typeof canAccess>[0]): ExportEntityType[] => {
  const allowed = getAllowedExportTypes(c);
  if (allowed.length === 0) {
    throw new ForbiddenException('You do not have permission to access exports');
  }
  return allowed;
};

const assertEntityTypePermission = (
  c: Parameters<typeof canAccess>[0],
  entityType: ExportEntityType
) => {
  const hasPermission =
    entityType === 'payments'
      ? canAccess(c, PERMISSIONS.PAYMENTS_READ)
      : canAccess(c, PERMISSIONS.INVOICES_READ);

  if (!hasPermission) {
    throw new ForbiddenException(`You do not have permission to export ${entityType}`);
  }
};

export const exportsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const exportsService = new ExportsService(db);

  app.use('*', requireAuth);

  app.openapi(createExportJobRoute, async (c) => {
    const organizationId = c.get('activeOrganizationId');
    const userId = c.get('user')?.id ?? null;
    const input = c.req.valid('json');

    assertEntityTypePermission(c, input.entityType);

    const job = await exportsService.createExportJob(organizationId, userId, input);
    void triggerExportJobRunner().catch((error) => {
      logger.error('[Exports] Failed to trigger export runner after job creation', {
        exportId: job.id,
        organizationId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
    return c.json(job, 201);
  });

  app.openapi(getExportJobsRoute, async (c) => {
    const organizationId = c.get('activeOrganizationId');
    const allowedTypes = assertAnyExportReadPermission(c);
    const { page, limit, ...query } = c.req.valid('query');

    const jobs = await exportsService.getExportJobs(
      organizationId,
      page,
      limit,
      query,
      allowedTypes
    );
    return c.json(jobs, 200);
  });

  app.openapi(getExportJobRoute, async (c) => {
    const organizationId = c.get('activeOrganizationId');
    const params = c.req.valid('param');
    const exportId = requireParam(params, 'exportId');

    const job = await exportsService.getExportJob(organizationId, exportId);
    assertEntityTypePermission(c, job.entityType);
    return c.json(job, 200);
  });

  app.openapi(cancelExportJobRoute, async (c) => {
    const organizationId = c.get('activeOrganizationId');
    const userId = c.get('user')?.id ?? null;
    const params = c.req.valid('param');
    const exportId = requireParam(params, 'exportId');

    const existing = await exportsService.getExportJob(organizationId, exportId);
    assertEntityTypePermission(c, existing.entityType);

    const job = await exportsService.cancelExportJob(organizationId, exportId, userId);
    return c.json(job, 200);
  });

  app.openapi(downloadExportJobRoute, async (c) => {
    const organizationId = c.get('activeOrganizationId');
    const params = c.req.valid('param');
    const exportId = requireParam(params, 'exportId');

    const job = await exportsService.getExportJob(organizationId, exportId);
    assertEntityTypePermission(c, job.entityType);

    const downloadInfo = await exportsService.getExportDownloadInfo(organizationId, exportId);
    const contentType =
      downloadInfo.format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8';

    return new Response(Bun.file(downloadInfo.absolutePath), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${downloadInfo.fileName}"; filename*=UTF-8''${encodeURIComponent(downloadInfo.fileName)}`,
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  });

  return app;
};
