import { z } from '@hono/zod-openapi';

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
