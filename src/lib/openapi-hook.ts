import type { Context } from 'hono';

import type { ZodError } from 'zod';

import { ERROR_CODES } from '../config/constants';
import { getCurrentUTC } from './timestamps';

interface ValidationErrorResponse {
  success: false;
  error: {
    message: string;
    code: string;
    status: 400;
    details?: {
      field?: string;
      issues: Array<{ field: string; message?: string }>;
    };
  };
  timestamp: string;
  path: string;
}

const formatZodError = (error: ZodError, path: string): ValidationErrorResponse => {
  const issues = error.issues.map((issue) => ({
    field: issue.path.map(String).join('.'),
    message: issue.message,
  }));

  const firstIssue = issues[0];

  return {
    success: false,
    error: {
      message: firstIssue?.message || 'Validation failed',
      code: ERROR_CODES.VALIDATION_ERROR,
      status: 400,
      details: {
        field: firstIssue?.field,
        issues,
      },
    },
    timestamp: getCurrentUTC(),
    path,
  };
};

export const validationHook = (
  result: { success: true; data: unknown } | { success: false; error: ZodError },
  c: Context
) => {
  if (!result.success) {
    const errorResponse = formatZodError(result.error, c.req.path);
    return c.json(errorResponse, 400);
  }
  return undefined;
};
