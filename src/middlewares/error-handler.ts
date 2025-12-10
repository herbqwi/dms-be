import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

import { ERROR_CODES, ERROR_MESSAGES } from '../config/constants';
import { logger } from '../config/logger';
import type { ErrorResponse } from '../lib/error-schema';
import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '../lib/exceptions';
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
