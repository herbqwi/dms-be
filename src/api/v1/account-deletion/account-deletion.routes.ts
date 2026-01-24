import type { Database } from '../../../db';
import { UnauthorizedException } from '../../../lib/exceptions';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireAuth } from '../../../middlewares/auth';
import {
  getEligibleOwnersRoute,
  getOwnedClinicsRoute,
  initiateAccountDeletionRoute,
} from './account-deletion.openapi';
import { AccountDeletionService } from './account-deletion.service';

export const accountDeletionRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const accountDeletionService = new AccountDeletionService(db);
  app.use('*', requireAuth);
  app.openapi(getOwnedClinicsRoute, async (c) => {
    const user = c.get('user');
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }
    const result = await accountDeletionService.getOwnedClinics(user.id);
    return c.json(result, 200);
  });
  app.openapi(getEligibleOwnersRoute, async (c) => {
    const user = c.get('user');
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }
    const result = await accountDeletionService.getEligibleOwners(user.id);
    return c.json(result, 200);
  });
  app.openapi(initiateAccountDeletionRoute, async (c) => {
    const user = c.get('user');
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }
    const body = c.req.valid('json');
    const result = await accountDeletionService.initiateAccountDeletion(user.id, user.email, body);
    return c.json(result, 200);
  });
  return app;
};
