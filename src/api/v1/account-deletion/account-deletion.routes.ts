import { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../../db';
import { UnauthorizedException } from '../../../lib/exceptions';
import { requireAuth } from '../../../middlewares/auth';
import type { AppVariables } from '../../../types/hono';
import {
  acceptOwnershipTransferRoute,
  cancelAccountDeletionRoute,
  getOwnedClinicsRoute,
  getPendingDeletionStatusRoute,
  initiateAccountDeletionRoute,
} from './account-deletion.openapi';
import { AccountDeletionService } from './account-deletion.service';

export const accountDeletionRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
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

  app.openapi(getPendingDeletionStatusRoute, async (c) => {
    const user = c.get('user');
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }
    const result = await accountDeletionService.getPendingDeletionStatus(user.id);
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

  app.openapi(cancelAccountDeletionRoute, async (c) => {
    const user = c.get('user');
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }
    const result = await accountDeletionService.cancelAccountDeletion(user.id);
    return c.json(result, 200);
  });

  app.openapi(acceptOwnershipTransferRoute, async (c) => {
    const user = c.get('user');
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }
    const body = c.req.valid('json');
    const result = await accountDeletionService.acceptOwnershipTransfer(user.id, user.email, body);
    return c.json(result, 200);
  });

  return app;
};
