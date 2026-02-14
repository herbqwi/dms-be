import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam, withOrganizationAndAnyPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  createTreatmentRoute,
  getTreatmentRoute,
  getTreatmentsRoute,
  getTreatmentsSummaryRoute,
  updateTreatmentRoute,
} from './treatments.openapi';
import { TreatmentsService } from './treatments.service';

export const treatmentsRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const treatmentsService = new TreatmentsService(db);

  app.use('*', requireAuth);

  app.openapi(createTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, [PERMISSIONS.MY_VISITS_UPDATE, PERMISSIONS.OTHER_VISITS_UPDATE]);
    const input = c.req.valid('json');

    const createdTreatment = await treatmentsService.createTreatment(organizationId, input);
    return c.json(createdTreatment, 201);
  });

  app.openapi(getTreatmentsRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, [PERMISSIONS.MY_VISITS_READ, PERMISSIONS.OTHER_VISITS_READ]);
    const { page, limit, ...query } = c.req.valid('query');

    const treatments = await treatmentsService.getTreatments(organizationId, page, limit, query);
    return c.json(treatments, 200);
  });

  app.openapi(getTreatmentsSummaryRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, [PERMISSIONS.MY_VISITS_READ, PERMISSIONS.OTHER_VISITS_READ]);
    const query = c.req.valid('query');

    const treatmentsSummary = await treatmentsService.getTreatmentsSummary(organizationId, query);
    return c.json(treatmentsSummary, 200);
  });

  app.openapi(getTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, [PERMISSIONS.MY_VISITS_READ, PERMISSIONS.OTHER_VISITS_READ]);
    const params = c.req.valid('param');
    const treatmentId = requireParam(params, 'treatmentId');

    const treatment = await treatmentsService.getTreatment(organizationId, treatmentId);
    return c.json(treatment, 200);
  });

  app.openapi(updateTreatmentRoute, async (c) => {
    const organizationId = withOrganizationAndAnyPermission(c, [PERMISSIONS.MY_VISITS_UPDATE, PERMISSIONS.OTHER_VISITS_UPDATE]);
    const params = c.req.valid('param');
    const treatmentId = requireParam(params, 'treatmentId');
    const input = c.req.valid('json');

    const updatedTreatment = await treatmentsService.updateTreatment(
      organizationId,
      treatmentId,
      input
    );
    return c.json(updatedTreatment, 200);
  });

  return app;
};
