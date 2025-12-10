import { getCurrentUTC } from '../lib/timestamps';

export type { ErrorResponse } from '../lib/error-schema';
export type { PaginatedResponse, PaginationMeta } from '../lib/pagination';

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
