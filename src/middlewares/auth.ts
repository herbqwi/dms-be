import type { Context, Next } from 'hono';
import { HTTPException } from 'hono/http-exception';

export const requireAuth = async (c: Context, next: Next) => {
  const user = c.get('user');
  const session = c.get('session');

  if (!user || !session) {
    throw new HTTPException(401, { message: 'Unauthorized' });
  }

  await next();
};
