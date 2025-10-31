import { getCurrentUTC } from '../lib/timestamps';

export interface ApiResponse<T = unknown> {
  success: true;
  data: T;
  message?: string;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    [key: string]: unknown;
  };
  timestamp?: string;
}

export interface ErrorResponse {
  success: false;
  error: {
    message: string;
    code: string;
    status: number;
    details?: unknown;
    stack?: string;
  };
  timestamp: string;
  path: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function createSuccessResponse<T>(
  data: T,
  message?: string,
  meta?: ApiResponse<T>['meta']
): ApiResponse<T> {
  return {
    success: true,
    data,
    ...(message && { message }),
    ...(meta && { meta }),
    timestamp: getCurrentUTC(),
  };
}

export function createErrorResponse(
  message: string,
  code: string,
  status: number,
  path: string,
  details?: unknown,
  stack?: string
): ErrorResponse {
  return {
    success: false,
    error: {
      message,
      code,
      status,
      details,
      stack,
    },
    timestamp: getCurrentUTC(),
    path,
  };
}

export function createPaginationMeta(
  page: number,
  limit: number,
  total: number,
  totalPages: number
): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages,
  };
}
