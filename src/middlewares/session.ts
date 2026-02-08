import { getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';

import { auth } from '../auth';
import type { AppVariables } from '../types/hono';

interface CachedSession {
  user: AppVariables['user'];
  session: AppVariables['session'];
  activeOrganizationId: string | null;
  expiresAt: number;
}

const SESSION_COOKIE_NAME = 'better-auth.session_token';
const SECURE_SESSION_COOKIE_NAME = '__Secure-better-auth.session_token';
const SESSION_CACHE_TTL_MS = 5_000;
const SESSION_CACHE_CLEANUP_INTERVAL_MS = 60_000;

const sessionCache = new Map<string, CachedSession>();

setInterval(() => {
  const now = Date.now();
  for (const [key, cached] of sessionCache) {
    if (cached.expiresAt < now) sessionCache.delete(key);
  }
}, SESSION_CACHE_CLEANUP_INTERVAL_MS);

export function clearAllSessionCache(): void {
  sessionCache.clear();
}

export const sessionMiddleware = createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
  const isAuthRoute = c.req.path.startsWith('/api/auth/');

  const token =
    getCookie(c, SESSION_COOKIE_NAME) ?? getCookie(c, SECURE_SESSION_COOKIE_NAME);

  if (token && !isAuthRoute) {
    const cached = sessionCache.get(token);
    if (cached && cached.expiresAt > Date.now()) {
      c.set('user', cached.user);
      c.set('session', cached.session);
      c.set('activeOrganizationId', cached.activeOrganizationId);
      return next();
    }
  }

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

  const activeOrganizationId = sessionData.activeOrganizationId || null;
  c.set('activeOrganizationId', activeOrganizationId);

  if (token && !isAuthRoute) {
    sessionCache.set(token, {
      user: session.user,
      session: session.session,
      activeOrganizationId,
      expiresAt: Date.now() + SESSION_CACHE_TTL_MS,
    });
  }

  return next();
});
