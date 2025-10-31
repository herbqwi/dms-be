import { z } from '@hono/zod-openapi';

export interface PaginationParams {
  page: number;
  limit: number;
  offset?: number;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;

export const basePaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(DEFAULT_PAGE),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(DEFAULT_LIMIT),
});

export const paginationQuerySchema = z.object({
  page: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_PAGE)
    .openapi({
      param: {
        name: 'page',
        in: 'query',
      },
      example: 1,
      description: 'Page number (starts at 1)',
    }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_LIMIT)
    .default(DEFAULT_LIMIT)
    .openapi({
      param: {
        name: 'limit',
        in: 'query',
      },
      example: DEFAULT_LIMIT,
      description: `Number of items per page (max: ${MAX_LIMIT})`,
    }),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const calculateOffset = (page: number, limit: number): number => {
  const safePage = Math.max(1, page);
  return (safePage - 1) * limit;
};

export const calculateTotalPages = (total: number, limit: number): number => {
  return Math.ceil(total / limit);
};

export const createPaginatedResponse = <T>(
  data: T[],
  total: number,
  page: number,
  limit: number
): PaginatedResponse<T> => {
  const totalPages = calculateTotalPages(total, limit);

  return {
    data,
    meta: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

export const paginateArray = <T>(items: T[], page: number, limit: number): PaginatedResponse<T> => {
  const offset = calculateOffset(page, limit);
  const paginatedItems = items.slice(offset, offset + limit);
  return createPaginatedResponse(paginatedItems, items.length, page, limit);
};
