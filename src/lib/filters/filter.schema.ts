import { z } from '@hono/zod-openapi';

import { FILTER } from '../../config/constants';
import { createSortBySchema, sortOrderSchema } from '../schema-helpers';
import { FILTER_OPERATORS } from './filter.constants';
import type { FilterRegistry } from './filter.types';

const filterRuleSchema = z.object({
  kind: z.literal('rule'),
  field: z.string().min(1).max(100),
  operator: z.enum(FILTER_OPERATORS),
  value: z.unknown().optional(),
});

const filterGroupBaseSchema = z.object({
  kind: z.literal('group'),
  op: z.enum(['and', 'or']),
});

type FilterNodeInput =
  | z.infer<typeof filterRuleSchema>
  | (z.infer<typeof filterGroupBaseSchema> & { children: FilterNodeInput[] });

export const filterNodeSchema: z.ZodType<FilterNodeInput> = z.lazy(() =>
  z.union([
    filterRuleSchema,
    filterGroupBaseSchema.extend({
      children: z.array(filterNodeSchema).min(1).max(FILTER.MAX_GROUP_CHILDREN),
    }),
  ])
);

export const filterQueryParam = z
  .string()
  .optional()
  .openapi({
    param: { name: 'filter', in: 'query' },
    description:
      'JSON-encoded filter expression. Supports nested AND/OR groups with operators: eq, neq, contains, notContains, startsWith, endsWith, gt, gte, lt, lte, between, in, notIn, isEmpty, isNotEmpty.',
    example: JSON.stringify({
      kind: 'group',
      op: 'and',
      children: [{ kind: 'rule', field: 'isActive', operator: 'eq', value: true }],
    }),
  });

export const searchQueryParam = z
  .string()
  .max(FILTER.MAX_SEARCH_LENGTH)
  .optional()
  .openapi({
    param: { name: 'search', in: 'query' },
    description: 'Free-text search across searchable fields',
  });

export const createFilterableQuerySchema = <T extends FilterRegistry>(registry: T) => {
  const sortableFields = Object.entries(registry)
    .filter(([, def]) => def.sortable)
    .map(([name]) => name);

  const sortByValues =
    sortableFields.length > 0
      ? (sortableFields as [string, ...string[]])
      : (['createdAt'] as [string, ...string[]]);

  return z.object({
    search: searchQueryParam,
    filter: filterQueryParam,
    sortBy: createSortBySchema(sortByValues),
    sortOrder: sortOrderSchema,
  });
};
