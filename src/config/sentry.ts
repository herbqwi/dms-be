import type { Context } from 'hono';

import * as Sentry from '@sentry/bun';

import { env } from './env';
import { logger } from './logger';

const HEALTHCHECK_PATHS = new Set(['/api/v1/health', '/health', '/healthz']);
const DEFAULT_MAX_BREADCRUMBS = 100;
const DEFAULT_DEVELOPMENT_TRACES_SAMPLE_RATE = 1.0;
const DEFAULT_PRODUCTION_TRACES_SAMPLE_RATE = 0.15;

let sentryInitialized = false;

export interface SentryUserContext {
  id: string;
  email?: string | null;
  name?: string | null;
  activeOrganizationId?: string | null;
}

export interface RequestJourneyData {
  method: string;
  path: string;
  requestId?: string;
  userAgent?: string;
  status?: number;
  durationMs?: number;
}

const parseBoolean = (value: string | undefined, fallback: boolean, envKey: string): boolean => {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return fallback;
  }

  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true;
  }

  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false;
  }

  logger.warn(`[Sentry] Invalid ${envKey} value "${value}", using fallback ${fallback}`);
  return fallback;
};

const parseSampleRate = (value: string | undefined, fallback: number, envKey: string): number => {
  const normalized = value?.trim();
  if (!normalized) {
    return fallback;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    logger.warn(`[Sentry] Invalid ${envKey} value "${value}", expected 0..1, using ${fallback}`);
    return fallback;
  }

  return parsed;
};

const parsePositiveInteger = (
  value: string | undefined,
  fallback: number,
  envKey: string
): number => {
  const normalized = value?.trim();
  if (!normalized) {
    return fallback;
  }

  const parsed = Number.parseInt(normalized, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    logger.warn(`[Sentry] Invalid ${envKey} value "${value}", using ${fallback}`);
    return fallback;
  }

  return parsed;
};

const hasSentryDsn = (): boolean => {
  return Boolean(env.SENTRY_DSN?.trim());
};

const getSentryEnvironment = (): string => {
  return env.SENTRY_ENVIRONMENT?.trim() || env.NODE_ENV;
};

const getSentryRelease = (): string | undefined => {
  const release = env.SENTRY_RELEASE?.trim();
  return release ? release : undefined;
};

const extractPathFromUrl = (url: string): string => {
  try {
    return new URL(url, 'http://localhost').pathname;
  } catch {
    return url.split('?')[0] || url;
  }
};

const normalizePath = (path: string): string => {
  return path.split('?')[0] || path;
};

const shouldIgnorePath = (path: string): boolean => {
  const normalizedPath = normalizePath(path);
  return HEALTHCHECK_PATHS.has(normalizedPath) || normalizedPath.startsWith('/api/v1/health');
};

const getErrorStatus = (error: Error): number | undefined => {
  const status = (error as Error & { status?: unknown }).status;
  if (typeof status === 'number') {
    return status;
  }

  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause && typeof cause === 'object' && 'status' in cause) {
    const causeStatus = (cause as { status?: unknown }).status;
    if (typeof causeStatus === 'number') {
      return causeStatus;
    }
  }

  return undefined;
};

const sanitizeRequestHeaders = (headers: Record<string, string>): Record<string, string> => {
  const sanitizedHeaders = { ...headers };

  delete sanitizedHeaders.authorization;
  delete sanitizedHeaders.Authorization;
  delete sanitizedHeaders.cookie;
  delete sanitizedHeaders.Cookie;
  delete sanitizedHeaders['x-api-key'];
  delete sanitizedHeaders['X-API-Key'];

  return sanitizedHeaders;
};

const getRequestLevel = (status?: number): Sentry.SeverityLevel => {
  if (!status) {
    return 'info';
  }
  if (status >= 500) {
    return 'error';
  }
  if (status >= 400) {
    return 'warning';
  }
  return 'info';
};

export const isSentryEnabled = (): boolean => {
  return sentryInitialized;
};

export const initSentry = (): void => {
  if (!hasSentryDsn()) {
    logger.info('[Sentry] SENTRY_DSN is empty. Monitoring is disabled.');
    sentryInitialized = false;
    return;
  }

  const tracesSampleRate = parseSampleRate(
    env.SENTRY_TRACES_SAMPLE_RATE,
    env.NODE_ENV === 'development'
      ? DEFAULT_DEVELOPMENT_TRACES_SAMPLE_RATE
      : DEFAULT_PRODUCTION_TRACES_SAMPLE_RATE,
    'SENTRY_TRACES_SAMPLE_RATE'
  );

  const maxBreadcrumbs = parsePositiveInteger(
    env.SENTRY_MAX_BREADCRUMBS,
    DEFAULT_MAX_BREADCRUMBS,
    'SENTRY_MAX_BREADCRUMBS'
  );

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: getSentryEnvironment(),
    release: getSentryRelease(),
    debug: parseBoolean(env.SENTRY_DEBUG, env.NODE_ENV === 'development', 'SENTRY_DEBUG'),
    sendDefaultPii: parseBoolean(env.SENTRY_SEND_DEFAULT_PII, false, 'SENTRY_SEND_DEFAULT_PII'),
    attachStacktrace: true,
    maxBreadcrumbs,
    tracesSampleRate,
    integrations: (defaultIntegrations) => {
      const hasHonoIntegration = defaultIntegrations.some((integration) => {
        return integration.name?.toLowerCase().includes('hono');
      });

      return hasHonoIntegration
        ? defaultIntegrations
        : [...defaultIntegrations, Sentry.honoIntegration()];
    },
    tracesSampler: (samplingContext) => {
      const requestUrl = samplingContext.normalizedRequest?.url;
      if (requestUrl && shouldIgnorePath(extractPathFromUrl(requestUrl))) {
        return 0;
      }

      return tracesSampleRate;
    },
    beforeBreadcrumb: (breadcrumb) => {
      if (breadcrumb.category === 'console' && breadcrumb.level === 'debug') {
        return null;
      }

      if (breadcrumb.category === 'journey.http') {
        const breadcrumbPath = breadcrumb.data?.path;
        if (typeof breadcrumbPath === 'string' && shouldIgnorePath(breadcrumbPath)) {
          return null;
        }
      }

      return breadcrumb;
    },
    beforeSend: (event) => {
      const requestHeaders = event.request?.headers;
      if (requestHeaders && typeof requestHeaders === 'object') {
        event.request = {
          ...event.request,
          headers: sanitizeRequestHeaders(requestHeaders as Record<string, string>),
        };
      }

      return event;
    },
  });

  Sentry.setTag('service', 'dms-be');
  Sentry.setTag('runtime', 'bun');
  Sentry.setTag('node_env', env.NODE_ENV);

  sentryInitialized = true;
  logger.info('[Sentry] Initialized successfully');
};

export const setupSentryErrorHandler = (
  app: Parameters<typeof Sentry.setupHonoErrorHandler>[0]
): void => {
  if (!sentryInitialized) {
    return;
  }

  Sentry.setupHonoErrorHandler(app, {
    shouldHandleError: (context) => {
      const error = context.error;
      if (!error) {
        return false;
      }

      const status = getErrorStatus(error);
      return status === undefined || status >= 500;
    },
  });
};

export const setSentryUserContext = (user: SentryUserContext | null): void => {
  if (!sentryInitialized) {
    return;
  }

  if (!user) {
    Sentry.setUser(null);
    Sentry.setTag('authenticated', 'false');
    Sentry.setTag('organization_id', 'none');
    return;
  }

  Sentry.setUser({
    id: user.id,
    email: user.email ?? undefined,
    username: user.name ?? undefined,
  });

  Sentry.setTag('authenticated', 'true');
  Sentry.setTag('organization_id', user.activeOrganizationId || 'none');
};

export const clearSentryUserContext = (): void => {
  setSentryUserContext(null);
};

export const trackJourneyRequestStart = (data: RequestJourneyData): void => {
  if (!sentryInitialized || shouldIgnorePath(data.path)) {
    return;
  }

  Sentry.addBreadcrumb({
    type: 'http',
    category: 'journey.http',
    level: 'info',
    message: `${data.method} ${data.path}`,
    data: {
      method: data.method,
      path: data.path,
      request_id: data.requestId,
      user_agent: data.userAgent,
    },
  });
};

export const trackJourneyRequestEnd = (data: RequestJourneyData): void => {
  if (!sentryInitialized || shouldIgnorePath(data.path)) {
    return;
  }

  const level = getRequestLevel(data.status);
  Sentry.addBreadcrumb({
    type: 'http',
    category: 'journey.http',
    level,
    message: `${data.method} ${data.path} -> ${data.status ?? 'unknown'}`,
    data: {
      method: data.method,
      path: data.path,
      status: data.status,
      duration_ms: data.durationMs,
      request_id: data.requestId,
      user_agent: data.userAgent,
    },
  });
};

export const captureSentryException = (
  error: unknown,
  context?: Record<string, unknown>
): string | undefined => {
  if (!sentryInitialized) {
    return undefined;
  }

  const normalizedError =
    error instanceof Error
      ? error
      : new Error(typeof error === 'string' ? error : 'Unknown error captured');

  return Sentry.withScope((scope) => {
    if (context) {
      scope.setContext('additional', context);
    }

    return Sentry.captureException(normalizedError);
  });
};

export const captureSentryMessage = (
  message: string,
  level: Sentry.SeverityLevel = 'info',
  context?: Record<string, unknown>
): string | undefined => {
  if (!sentryInitialized) {
    return undefined;
  }

  return Sentry.withScope((scope) => {
    scope.setLevel(level);

    if (context) {
      scope.setContext('additional', context);
    }

    return Sentry.captureMessage(message);
  });
};

export const trackBusinessEvent = (event: string, data?: Record<string, unknown>): void => {
  if (!sentryInitialized) {
    return;
  }

  Sentry.addBreadcrumb({
    category: 'business',
    message: event,
    level: 'info',
    data,
  });
};

export const trackUserIssue = (
  summary: string,
  data?: Record<string, unknown>
): string | undefined => {
  if (!sentryInitialized) {
    return undefined;
  }

  Sentry.addBreadcrumb({
    category: 'user.issue',
    message: summary,
    level: 'warning',
    data,
  });

  return captureSentryMessage(`User issue: ${summary}`, 'warning', data);
};

export const addSentryRequestContext = (c: Context): void => {
  if (!sentryInitialized || shouldIgnorePath(c.req.path)) {
    return;
  }

  Sentry.setContext('request', {
    method: c.req.method,
    path: c.req.path,
    userAgent: c.req.header('user-agent'),
  });
};

export { Sentry };
