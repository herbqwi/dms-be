import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import { StockService } from '../stock/stock.service';
import {
  addProcedureRoute,
  assignProcedureStockItemsRoute,
  createTreatmentPlanRoute,
  deleteProcedureRoute,
  deleteTreatmentPlanRoute,
  getProcedureStockItemsRoute,
  getTreatmentPlanRoute,
  getTreatmentPlansRoute,
  removeProcedureStockItemRoute,
  updateProcedureRoute,
  updateTreatmentPlanRoute,
} from './treatment-plans.openapi';
import { TreatmentPlansService } from './treatment-plans.service';

export const treatmentPlansRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const treatmentPlansService = new TreatmentPlansService(db);
  const stockService = new StockService(db);

  app.use('*', requireAuth);

  app.openapi(createTreatmentPlanRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_CREATE);
    const input = c.req.valid('json');

    const treatmentPlan = await treatmentPlansService.createTreatmentPlan(organizationId, input);

    return c.json(treatmentPlan, 201);
  });

  app.openapi(getTreatmentPlansRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_READ);
    const { page, limit, ...query } = c.req.valid('query');

    const treatmentPlans = await treatmentPlansService.getTreatmentPlans(
      organizationId,
      page,
      limit,
      query
    );

    return c.json(treatmentPlans, 200);
  });

  app.openapi(getTreatmentPlanRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_READ);
    const params = c.req.valid('param');
    const treatmentPlanId = requireParam(params, 'treatmentPlanId');

    const treatmentPlan = await treatmentPlansService.getTreatmentPlan(
      organizationId,
      treatmentPlanId
    );

    return c.json(treatmentPlan, 200);
  });

  app.openapi(updateTreatmentPlanRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_UPDATE);
    const params = c.req.valid('param');
    const treatmentPlanId = requireParam(params, 'treatmentPlanId');
    const input = c.req.valid('json');

    const treatmentPlan = await treatmentPlansService.updateTreatmentPlan(
      organizationId,
      treatmentPlanId,
      input
    );

    return c.json(treatmentPlan, 200);
  });

  app.openapi(deleteTreatmentPlanRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_DELETE);
    const params = c.req.valid('param');
    const treatmentPlanId = requireParam(params, 'treatmentPlanId');

    await treatmentPlansService.deleteTreatmentPlan(organizationId, treatmentPlanId);

    return c.body(null, 204);
  });

  app.openapi(addProcedureRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_UPDATE);
    const params = c.req.valid('param');
    const treatmentPlanId = requireParam(params, 'treatmentPlanId');
    const input = c.req.valid('json');

    const procedure = await treatmentPlansService.addProcedure(
      organizationId,
      treatmentPlanId,
      input
    );

    return c.json(procedure, 201);
  });

  app.openapi(updateProcedureRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_UPDATE);
    const params = c.req.valid('param');
    const treatmentPlanId = requireParam(params, 'treatmentPlanId');
    const procedureId = requireParam(params, 'procedureId');
    const input = c.req.valid('json');

    const procedure = await treatmentPlansService.updateProcedure(
      organizationId,
      treatmentPlanId,
      procedureId,
      input
    );

    return c.json(procedure, 200);
  });

  app.openapi(deleteProcedureRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_UPDATE);
    const params = c.req.valid('param');
    const treatmentPlanId = requireParam(params, 'treatmentPlanId');
    const procedureId = requireParam(params, 'procedureId');

    await treatmentPlansService.deleteProcedure(organizationId, treatmentPlanId, procedureId);

    return c.body(null, 204);
  });

  // Procedure stock item routes
  app.openapi(getProcedureStockItemsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_READ);
    const params = c.req.valid('param');
    const procedureId = requireParam(params, 'procedureId');

    const stockItems = await stockService.getProcedureStockItems(organizationId!, procedureId);

    return c.json({ data: stockItems }, 200);
  });

  app.openapi(assignProcedureStockItemsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_UPDATE);
    const params = c.req.valid('param');
    const procedureId = requireParam(params, 'procedureId');
    const input = c.req.valid('json');

    await stockService.assignStockToProcedure(organizationId!, procedureId, input.items);

    // Return updated stock items
    const stockItems = await stockService.getProcedureStockItems(organizationId!, procedureId);

    return c.json({ data: stockItems }, 200);
  });

  app.openapi(removeProcedureStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.TREATMENT_PLANS_UPDATE);
    const params = c.req.valid('param');
    const procedureId = requireParam(params, 'procedureId');
    const stockItemId = requireParam(params, 'stockItemId');

    await stockService.removeStockFromProcedure(organizationId!, procedureId, stockItemId);

    return c.body(null, 204);
  });

  return app;
};
