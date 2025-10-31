import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

import { ERROR_MESSAGES } from '../config/constants';
import { logger } from '../config/logger';
import type { ErrorResponse } from '../lib/error-schema';
import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '../lib/exceptions';
import { getCurrentUTC } from '../lib/timestamps';

export const errorHandler = (err: Error | HTTPException, c: Context) => {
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
          details: err.cause,
        },
        timestamp: getCurrentUTC(),
        path: c.req.path,
      },
      status
    );
  }

  if (err.name === 'ZodError') {
    return c.json<ErrorResponse>(
      {
        success: false,
        error: {
          message: 'Validation failed',
          code: 'VALIDATION_ERROR',
          status: 400,
          details: err,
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
        code: 'INTERNAL_SERVER_ERROR',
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
        code: 'NOT_FOUND',
        status: 404,
      },
      timestamp: getCurrentUTC(),
      path: c.req.path,
    },
    404
  );
};

export const handleError = (error: unknown, defaultMessage?: string): never => {
  if (error instanceof HTTPException) {
    throw error;
  }

  if (error instanceof Error) {
    if (error.message.includes('not found')) {
      throw new NotFoundException(error.message);
    }
    if (error.message.includes('already exists') || error.message.includes('duplicate')) {
      throw new ConflictException(error.message);
    }
    if (error.message.includes('Invalid') || error.message.includes('required')) {
      throw new BadRequestException(error.message);
    }

    throw new InternalServerErrorException(defaultMessage);
  }

  throw new InternalServerErrorException(defaultMessage);
};

export const getIdFromParam = (c: Context, paramName = 'id'): number => {
  const id = Number(c.req.param(paramName));
  if (isNaN(id) || id <= 0) {
    throw new BadRequestException(ERROR_MESSAGES.INVALID_ID);
  }
  return id;
};

export const parseQueryInt = (
  value: string | undefined,
  defaultValue: number,
  maxValue?: number
): number => {
  if (!value) return defaultValue;
  const parsed = Number(value);

  if (maxValue && parsed > maxValue) {
    return maxValue;
  }

  return isNaN(parsed) || parsed < 1 ? defaultValue : parsed;
};

function getErrorCode(status: number): string {
  const codes: Record<number, string> = {
    400: 'BAD_REQUEST',
    401: 'UNAUTHORIZED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    405: 'METHOD_NOT_ALLOWED',
    409: 'CONFLICT',
    422: 'UNPROCESSABLE_ENTITY',
    429: 'TOO_MANY_REQUESTS',
    500: 'INTERNAL_SERVER_ERROR',
    502: 'BAD_GATEWAY',
    503: 'SERVICE_UNAVAILABLE',
  };

  return codes[status] || 'UNKNOWN_ERROR';
}
