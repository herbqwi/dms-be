import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  assignPatientAllergiesRoute,
  createAllergyRoute,
  deleteAllergyRoute,
  getAllergiesRoute,
  getPatientAllergiesRoute,
  removePatientAllergyRoute,
  updateAllergyRoute,
} from './allergies.openapi';
import { AllergiesService } from './allergies.service';

export const allergiesRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const allergiesService = new AllergiesService(db);

  app.use('*', requireAuth);

  app.openapi(createAllergyRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ALLERGIES_CREATE);
    const input = c.req.valid('json');

    const created = await allergiesService.create(organizationId, input);
    return c.json(created, 201);
  });

  app.openapi(getAllergiesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ALLERGIES_READ);
    const query = c.req.valid('query');

    const allergies = await allergiesService.list(organizationId, query);
    return c.json(allergies, 200);
  });

  app.openapi(updateAllergyRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ALLERGIES_UPDATE);
    const params = c.req.valid('param');
    const allergyId = requireParam(params, 'allergyId');
    const input = c.req.valid('json');

    const updated = await allergiesService.update(organizationId, allergyId, input);
    return c.json(updated, 200);
  });

  app.openapi(deleteAllergyRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ALLERGIES_DELETE);
    const params = c.req.valid('param');
    const allergyId = requireParam(params, 'allergyId');

    await allergiesService.delete(organizationId, allergyId);
    return c.body(null, 204);
  });

  app.openapi(getPatientAllergiesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ALLERGIES_READ);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');

    const result = await allergiesService.getPatientAllergies(organizationId, patientId);
    return c.json(result, 200);
  });

  app.openapi(assignPatientAllergiesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ALLERGIES_UPDATE);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');
    const { allergyIds } = c.req.valid('json');

    const result = await allergiesService.assignToPatient(organizationId, patientId, allergyIds);
    return c.json(result, 200);
  });

  app.openapi(removePatientAllergyRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.ALLERGIES_DELETE);
    const params = c.req.valid('param');
    const patientId = requireParam(params, 'patientId');
    const allergyId = requireParam(params, 'allergyId');

    await allergiesService.removeFromPatient(organizationId, patientId, allergyId);
    return c.body(null, 204);
  });

  return app;
};
