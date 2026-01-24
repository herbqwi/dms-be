import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

import { ZodError } from 'zod';

import { ERROR_CODES } from '../config/constants';
import { logger } from '../config/logger';
import type { ErrorResponse } from '../lib/error-schema';
import type { BaseHttpException, ErrorDetails } from '../lib/exceptions';
import { getCurrentUTC } from '../lib/timestamps';

const STATUS_TO_ERROR_CODE: Record<number, string> = {
  400: ERROR_CODES.BAD_REQUEST,
  401: ERROR_CODES.UNAUTHORIZED,
  403: ERROR_CODES.FORBIDDEN,
  404: ERROR_CODES.NOT_FOUND,
  405: ERROR_CODES.METHOD_NOT_ALLOWED,
  409: ERROR_CODES.CONFLICT,
  422: ERROR_CODES.UNPROCESSABLE_ENTITY,
  429: ERROR_CODES.TOO_MANY_REQUESTS,
  500: ERROR_CODES.INTERNAL_SERVER_ERROR,
  502: ERROR_CODES.BAD_GATEWAY,
  503: ERROR_CODES.SERVICE_UNAVAILABLE,
};

const getErrorCode = (status: number): string => {
  return STATUS_TO_ERROR_CODE[status] || 'UNKNOWN_ERROR';
};

function isBaseHttpException(err: unknown): err is BaseHttpException {
  return (
    err !== null &&
    typeof err === 'object' &&
    'code' in err &&
    typeof (err as BaseHttpException).code === 'string'
  );
}

function extractZodFieldErrors(err: unknown): ErrorDetails | undefined {
  if (!err || typeof err !== 'object' || !('issues' in err)) return undefined;
  const zodError = err as { issues: Array<{ path: (string | number)[]; message: string }> };
  if (!Array.isArray(zodError.issues) || zodError.issues.length === 0) return undefined;
  const firstIssue = zodError.issues[0];
  if (!firstIssue) return undefined;
  if (firstIssue.path.length > 0) {
    return {
      field: String(firstIssue.path[firstIssue.path.length - 1]),
      issues: zodError.issues.map((issue) => ({
        field: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    };
  }
  return { issues: zodError.issues.map((issue) => ({ field: issue.path.map(String).join('.') })) };
}

export const errorHandler = (err: Error | HTTPException, c: Context) => {
  if (isBaseHttpException(err)) {
    const status = err.status;
    const message = err.message;
    const code = err.code;
    const details = err.details;

    c.header('Content-Type', 'application/json');
    return c.json<ErrorResponse>(
      {
        success: false,
        error: {
          message,
          code,
          status,
          details,
        },
        timestamp: getCurrentUTC(),
        path: c.req.path,
      },
      status
    );
  }

  if (err instanceof HTTPException) {
    const status = err.status;
    const message = err.message;

    c.header('Content-Type', 'application/json');
    return c.json<ErrorResponse>(
      {
        success: false,
        error: {
          message,
          code: getErrorCode(status),
          status,
          details: err.cause as ErrorDetails | undefined,
        },
        timestamp: getCurrentUTC(),
        path: c.req.path,
      },
      status
    );
  }

  if (err instanceof ZodError) {
    const fieldErrors = extractZodFieldErrors(err);
    return c.json<ErrorResponse>(
      {
        success: false,
        error: {
          message: 'Validation failed',
          code: ERROR_CODES.VALIDATION_ERROR,
          status: 400,
          details: fieldErrors,
        },
        timestamp: getCurrentUTC(),
        path: c.req.path,
      },
      400
    );
  }

  const isDevelopment = process.env.NODE_ENV === 'development';
  logger.error('Unhandled error:', err);

  return c.json<ErrorResponse>(
    {
      success: false,
      error: {
        message: isDevelopment ? err.message : 'Internal server error',
        code: ERROR_CODES.INTERNAL_SERVER_ERROR,
        status: 500,
        stack: isDevelopment ? err.stack : undefined,
      },
      timestamp: getCurrentUTC(),
      path: c.req.path,
    },
    500
  );
};

export const notFoundHandler = (c: Context) => {
  return c.json<ErrorResponse>(
    {
      success: false,
      error: {
        message: 'Route not found',
        code: ERROR_CODES.NOT_FOUND,
        status: 404,
      },
      timestamp: getCurrentUTC(),
      path: c.req.path,
    },
    404
  );
};
