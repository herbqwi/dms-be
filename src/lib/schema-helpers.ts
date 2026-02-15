import { z } from '@hono/zod-openapi';

const DECIMAL_REGEX = /^\d+(\.\d+)?$/;

export const moneyInputSchema = z
  .union([
    z.string().regex(DECIMAL_REGEX, 'Must be a non-negative decimal number string'),
    z.number().nonnegative().finite()
  ])
  .transform((val) => (typeof val === 'number' ? String(val) : val))
  .openapi({ description: 'Monetary value as a decimal string or number', example: '150.50' });

export const moneyResponseSchema = z.string().openapi({
  description: 'Monetary value as a decimal string',
  example: '150.50',
});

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

export const dateTimeSchema = z.union([z.date(), z.string()]);

export const timestampsSchema = {
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,
};

const sanitizeString = (str: string): string => {
  return str
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+=/gi, '')
    .trim();
};

export const sanitizedString = (minLength?: number, maxLength?: number) => {
  let schema = z.string();
  if (minLength) schema = schema.min(minLength, `Must be at least ${minLength} characters`);
  if (maxLength) schema = schema.max(maxLength, `Must be less than ${maxLength} characters`);
  return schema.transform(sanitizeString);
};

export const uuidParamSchema = z.object({
  id: z.uuid(),
});

export const createUuidParamSchema = (paramName: string) =>
  z.object({
    [paramName]: z.uuid(),
  });

export const createTextIdParamSchema = (paramName: string) =>
  z.object({
    [paramName]: z.string().min(1),
  });

export const pickDefinedFields = <T extends Record<string, unknown>>(
  input: T,
  nullableFields: (keyof T)[] = []
): Partial<T> => {
  const result: Partial<T> = {};

  for (const key of Object.keys(input) as (keyof T)[]) {
    const value = input[key];
    if (value !== undefined) {
      if (nullableFields.includes(key)) {
        result[key] = (value || null) as T[keyof T];
      } else {
        result[key] = value;
      }
    }
  }

  return result;
};

export type NullableFieldsOf<T> = {
  [K in keyof T]: null extends T[K] ? K : never;
}[keyof T];

export const sortOrderValues = ['asc', 'desc'] as const;
export type SortOrder = (typeof sortOrderValues)[number];

export const sortOrderSchema = z
  .enum(sortOrderValues)
  .optional()
  .openapi({
    param: { name: 'sortOrder', in: 'query' },
    example: 'desc',
    description: 'Sort order (asc or desc, defaults to desc)',
  });

export const createSortBySchema = <T extends readonly [string, ...string[]]>(
  sortFields: T,
  paramName = 'sortBy'
) => {
  return z
    .enum(sortFields)
    .optional()
    .openapi({
      param: { name: paramName, in: 'query' },
      example: sortFields[0],
      description: `Field to sort by: ${sortFields.join(', ')}`,
    });
};

export const createSortOrderSchema = (paramName = 'sortOrder') => {
  return z
    .enum(sortOrderValues)
    .optional()
    .openapi({
      param: { name: paramName, in: 'query' },
      example: 'desc',
      description: 'Sort order (asc or desc, defaults to desc)',
    });
};

export type SortingQuery<T extends string = string> = {
  sortBy?: T;
  sortOrder?: SortOrder;
};

export const booleanQueryParam = () => z.enum(['true', 'false']).transform((val) => val === 'true');
