import { z } from 'zod';

export const paginationMetaSchema = z.object({
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  totalPages: z.number().int().min(0),
  hasNextPage: z.boolean(),
  hasPrevPage: z.boolean(),
});

export const createPaginatedResponseSchema = <T extends z.ZodType>(dataSchema: T) => {
  return z.object({
    data: z.array(dataSchema),
    meta: paginationMetaSchema,
  });
};

export const timestampsSchema = {
  createdAt: z.string(),
  updatedAt: z.string(),
};
