import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  addProcedureRoute,
  createTreatmentPlanRoute,
  deleteProcedureRoute,
  deleteTreatmentPlanRoute,
  getTreatmentPlanRoute,
  getTreatmentPlansRoute,
  updateProcedureRoute,
  updateTreatmentPlanRoute,
} from './treatment-plans.openapi';
import { TreatmentPlansService } from './treatment-plans.service';

export const treatmentPlansRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  const treatmentPlansService = new TreatmentPlansService(db);

  app.use('*', requireAuth);

  app.openapi(createTreatmentPlanRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const input = c.req.valid('json');

    const treatmentPlan = await treatmentPlansService.createTreatmentPlan(
      activeOrganizationId,
      input
    );

    return c.json(treatmentPlan, 201);
  });

  app.openapi(getTreatmentPlansRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { page, limit, ...query } = c.req.valid('query');

    const treatmentPlans = await treatmentPlansService.getTreatmentPlans(
      activeOrganizationId,
      page,
      limit,
      query
    );

    return c.json(treatmentPlans, 200);
  });

  app.openapi(getTreatmentPlanRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { treatmentPlanId } = c.req.valid('param');

    const treatmentPlan = await treatmentPlansService.getTreatmentPlan(
      activeOrganizationId,
      treatmentPlanId!
    );

    return c.json(treatmentPlan, 200);
  });

  app.openapi(updateTreatmentPlanRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { treatmentPlanId } = c.req.valid('param');
    const input = c.req.valid('json');

    const treatmentPlan = await treatmentPlansService.updateTreatmentPlan(
      activeOrganizationId,
      treatmentPlanId!,
      input
    );

    return c.json(treatmentPlan, 200);
  });

  app.openapi(deleteTreatmentPlanRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { treatmentPlanId } = c.req.valid('param');

    await treatmentPlansService.deleteTreatmentPlan(activeOrganizationId, treatmentPlanId!);

    return c.body(null, 204);
  });

  app.openapi(addProcedureRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { treatmentPlanId } = c.req.valid('param');
    const input = c.req.valid('json');

    const procedure = await treatmentPlansService.addProcedure(
      activeOrganizationId,
      treatmentPlanId!,
      input
    );

    return c.json(procedure, 201);
  });

  app.openapi(updateProcedureRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { treatmentPlanId, procedureId } = c.req.valid('param');
    const input = c.req.valid('json');

    const procedure = await treatmentPlansService.updateProcedure(
      activeOrganizationId,
      treatmentPlanId!,
      procedureId!,
      input
    );

    return c.json(procedure, 200);
  });

  app.openapi(deleteProcedureRoute, async (c) => {
    const activeOrganizationId = c.get('activeOrganizationId');
    const { treatmentPlanId, procedureId } = c.req.valid('param');

    await treatmentPlansService.deleteProcedure(
      activeOrganizationId,
      treatmentPlanId!,
      procedureId!
    );

    return c.body(null, 204);
  });

  return app;
};
