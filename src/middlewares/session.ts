import { createMiddleware } from 'hono/factory';

import { auth } from '../auth';
import type { AppVariables } from '../types/hono';

export const sessionMiddleware = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });

  if (!session) {
    c.set('user', null);
    c.set('session', null);
    c.set('activeOrganizationId', null);
    return next();
  }

  c.set('user', session.user);
  c.set('session', session.session);

  const sessionData = session.session as typeof session.session & {
    activeOrganizationId?: string | null | undefined;
  };

  c.set('activeOrganizationId', sessionData.activeOrganizationId || null);

  return next();
});
