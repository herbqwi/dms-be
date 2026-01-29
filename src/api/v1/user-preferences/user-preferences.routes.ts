import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireAuth } from '../../../middlewares/auth';
import {
  getUserPreferencesRoute,
  updateUserPreferencesRoute,
} from './user-preferences.openapi';
import { UserPreferencesService } from './user-preferences.service';

export const userPreferencesRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const userPreferencesService = new UserPreferencesService(db);

  app.use('*', requireAuth);

  app.openapi(getUserPreferencesRoute, async (c) => {
    const userId = c.get('user')?.id ?? null;

    const preferences = await userPreferencesService.getUserPreferences(userId);

    return c.json(preferences, 200);
  });

  app.openapi(updateUserPreferencesRoute, async (c) => {
    const userId = c.get('user')?.id ?? null;
    const body = c.req.valid('json');

    const preferences = await userPreferencesService.updateUserPreferences(userId, body);

    return c.json(preferences, 200);
  });

  return app;
};
