import type { Context, Next } from 'hono';

import { UnauthorizedException } from '../lib/exceptions';
import { createSubscriptionCache } from '../lib/subscription-limits';

export const requireAuth = async (c: Context, next: Next) => {
  const user = c.get('user');
  const session = c.get('session');

  if (!user || !session) {
    throw new UnauthorizedException();
  }

  if (!c.get('subscriptionCache')) {
    c.set('subscriptionCache', createSubscriptionCache());
  }

  await next();
};
