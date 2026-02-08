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

export function invalidateSessionCache(token: string): void {
  const existed = sessionCache.has(token);
  sessionCache.delete(token);
  // #region agent log
  fetch('http://127.0.0.1:7252/ingest/e708b8b2-a866-421d-8c08-d0328dbfe069',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'session.ts:INVALIDATE',message:'Cache invalidation called',data:{tokenPrefix:token.substring(0,8),existed,cacheSize:sessionCache.size},hypothesisId:'C_FIX',timestamp:Date.now()})}).catch(()=>{});
  // #endregion
}

export function clearAllSessionCache(): void {
  const size = sessionCache.size;
  sessionCache.clear();
  // #region agent log
  fetch('http://127.0.0.1:7252/ingest/e708b8b2-a866-421d-8c08-d0328dbfe069',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'session.ts:CLEAR_ALL',message:'Cleared entire session cache',data:{clearedEntries:size},hypothesisId:'C_FIX',timestamp:Date.now()})}).catch(()=>{});
  // #endregion
}

export function getSessionToken(headers: Headers): string | undefined {
  const cookieHeader = headers.get('cookie');
  if (!cookieHeader) return undefined;

  const cookies = cookieHeader.split(';').map((c) => c.trim());
  for (const cookie of cookies) {
    if (cookie.startsWith(`${SESSION_COOKIE_NAME}=`)) {
      const value = cookie.slice(SESSION_COOKIE_NAME.length + 1);
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
    if (cookie.startsWith(`${SECURE_SESSION_COOKIE_NAME}=`)) {
      const value = cookie.slice(SECURE_SESSION_COOKIE_NAME.length + 1);
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return undefined;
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
      // #region agent log
      fetch('http://127.0.0.1:7252/ingest/e708b8b2-a866-421d-8c08-d0328dbfe069',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'session.ts:CACHE_HIT',message:'Session cache HIT',data:{path:c.req.path,method:c.req.method,activeOrganizationId:cached.activeOrganizationId,expiresIn:cached.expiresAt-Date.now(),tokenPrefix:token.substring(0,8)},hypothesisId:'C',timestamp:Date.now()})}).catch(()=>{});
      // #endregion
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

  // #region agent log
  fetch('http://127.0.0.1:7252/ingest/e708b8b2-a866-421d-8c08-d0328dbfe069',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'session.ts:CACHE_MISS',message:'Session cache MISS - fetched from DB',data:{path:c.req.path,method:c.req.method,activeOrganizationId,isAuthRoute,tokenPrefix:token?token.substring(0,8):'none'},hypothesisId:'C',timestamp:Date.now()})}).catch(()=>{});
  // #endregion

  return next();
});
