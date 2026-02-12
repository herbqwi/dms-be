import type { Context, Next } from 'hono';

import { and, eq } from 'drizzle-orm';

import { ERROR_CODES } from '../config/constants';
import { db } from '../db';
import { currencyConversionBatch } from '../db/schema';
import { ConflictException } from '../lib/exceptions';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const EXEMPT_PATH_PATTERNS = [/\/currency-conversions\/[^/]+$/, /\/currency-conversions$/];

const isExemptPath = (path: string, method: string): boolean => {
  if (method === 'GET') {
    return true;
  }

  return EXEMPT_PATH_PATTERNS.some((pattern) => pattern.test(path));
};

export const conversionGuard = async (c: Context, next: Next) => {
  const method = c.req.method;

  if (!MUTATING_METHODS.has(method)) {
    return next();
  }

  const organizationId = c.get('activeOrganizationId');
  if (!organizationId) {
    return next();
  }

  if (isExemptPath(c.req.path, method)) {
    return next();
  }

  const processingBatch = await db.query.currencyConversionBatch.findFirst({
    where: and(
      eq(currencyConversionBatch.organizationId, organizationId),
      eq(currencyConversionBatch.status, 'processing')
    ),
    columns: { id: true },
  });

  if (processingBatch) {
    throw new ConflictException(
      'A currency conversion is currently in progress. Please wait until it completes before making changes.',
      ERROR_CODES.CURRENCY_CONVERSION_IN_PROGRESS
    );
  }

  return next();
};
