import { and, asc, desc, or, type SQL, sql } from 'drizzle-orm';

import { FILTER } from '../../config/constants';
import { BadRequestException } from '../exceptions';
import {
  ARRAY_VALUE_OPERATORS,
  type FilterFieldType,
  type FilterOperator,
  OPERATORS_BY_FIELD_TYPE,
  RANGE_VALUE_OPERATORS,
  VALUE_LESS_OPERATORS,
} from './filter.constants';
import { filterNodeSchema } from './filter.schema';
import type {
  CompiledFilterResult,
  FilterableQuery,
  FilterFieldDefinition,
  FilterMetadataField,
  FilterNode,
  FilterRegistry,
  FilterRule,
} from './filter.types';

const parseFilterParam = (filterJson: string | undefined): FilterNode | undefined => {
  if (!filterJson) return undefined;

  let parsed: unknown;
  try {
    parsed = JSON.parse(filterJson);
  } catch {
    throw new BadRequestException('Filter parameter contains invalid JSON', 'INVALID_FILTER_JSON');
  }

  const result = filterNodeSchema.safeParse(parsed);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new BadRequestException('Invalid filter structure', 'INVALID_FILTER', {
      errors: details,
    });
  }

  return result.data as FilterNode;
};

const validateDepth = (node: FilterNode, depth: number, path: string): void => {
  if (depth > FILTER.MAX_DEPTH) {
    throw new BadRequestException(
      `Filter nesting exceeds maximum depth of ${FILTER.MAX_DEPTH}`,
      'FILTER_MAX_DEPTH_EXCEEDED',
      { path }
    );
  }

  if (node.kind === 'group') {
    for (let i = 0; i < node.children.length; i++) {
      validateDepth(node.children[i]!, depth + 1, `${path}.children[${i}]`);
    }
  }
};

const countRules = (node: FilterNode): number => {
  if (node.kind === 'rule') return 1;
  return node.children.reduce((total, child) => total + countRules(child), 0);
};

const validateScalarValue = (
  value: unknown,
  fieldDef: FilterFieldDefinition,
  field: string,
  path: string
): void => {
  switch (fieldDef.type) {
    case 'text':
      if (typeof value !== 'string') {
        throw new BadRequestException(
          `Value must be a string for text field '${field}'`,
          'FILTER_VALUE_TYPE_MISMATCH',
          { path }
        );
      }
      if (value.length > FILTER.MAX_VALUE_LENGTH) {
        throw new BadRequestException(
          `Value exceeds maximum length of ${FILTER.MAX_VALUE_LENGTH}`,
          'FILTER_VALUE_TOO_LONG',
          { path }
        );
      }
      break;

    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new BadRequestException(
          `Value must be a finite number for field '${field}'`,
          'FILTER_VALUE_TYPE_MISMATCH',
          { path }
        );
      }
      break;

    case 'boolean':
      if (typeof value !== 'boolean') {
        throw new BadRequestException(
          `Value must be a boolean for field '${field}'`,
          'FILTER_VALUE_TYPE_MISMATCH',
          { path }
        );
      }
      break;

    case 'date':
      if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
        throw new BadRequestException(
          `Value must be a valid ISO date string for field '${field}'`,
          'FILTER_VALUE_TYPE_MISMATCH',
          { path }
        );
      }
      break;

    case 'enum':
      if (typeof value !== 'string') {
        throw new BadRequestException(
          `Value must be a string for enum field '${field}'`,
          'FILTER_VALUE_TYPE_MISMATCH',
          { path }
        );
      }
      if (fieldDef.enumValues && !fieldDef.enumValues.includes(value)) {
        throw new BadRequestException(
          `Invalid value '${value}' for field '${field}'. Allowed: ${fieldDef.enumValues.join(', ')}`,
          'FILTER_INVALID_ENUM_VALUE',
          { path, allowedValues: [...fieldDef.enumValues] }
        );
      }
      break;

    case 'uuid':
      if (typeof value !== 'string') {
        throw new BadRequestException(
          `Value must be a string for UUID field '${field}'`,
          'FILTER_VALUE_TYPE_MISMATCH',
          { path }
        );
      }
      break;
  }
};

const validateRuleValue = (
  rule: FilterRule,
  fieldDef: FilterFieldDefinition,
  path: string
): void => {
  const { operator, value, field } = rule;

  if (VALUE_LESS_OPERATORS.includes(operator)) return;

  if (value === undefined || value === null) {
    throw new BadRequestException(
      `Value is required for operator '${operator}' on field '${field}'`,
      'FILTER_VALUE_REQUIRED',
      { path: `${path}.value` }
    );
  }

  if (ARRAY_VALUE_OPERATORS.includes(operator)) {
    if (!Array.isArray(value)) {
      throw new BadRequestException(
        `Value must be an array for operator '${operator}' on field '${field}'`,
        'FILTER_VALUE_TYPE_MISMATCH',
        { path: `${path}.value` }
      );
    }
    if (value.length === 0) {
      throw new BadRequestException(
        `Array value must not be empty for operator '${operator}' on field '${field}'`,
        'FILTER_VALUE_EMPTY_ARRAY',
        { path: `${path}.value` }
      );
    }
    if (value.length > FILTER.MAX_IN_VALUES) {
      throw new BadRequestException(
        `Array value exceeds maximum of ${FILTER.MAX_IN_VALUES} items`,
        'FILTER_VALUE_ARRAY_TOO_LONG',
        { path: `${path}.value` }
      );
    }
    for (let i = 0; i < value.length; i++) {
      validateScalarValue(value[i], fieldDef, field, `${path}.value[${i}]`);
    }
    return;
  }

  if (RANGE_VALUE_OPERATORS.includes(operator)) {
    if (!Array.isArray(value) || value.length !== 2) {
      throw new BadRequestException(
        `Value must be a [min, max] tuple for operator '${operator}' on field '${field}'`,
        'FILTER_VALUE_TYPE_MISMATCH',
        { path: `${path}.value` }
      );
    }
    validateScalarValue(value[0], fieldDef, field, `${path}.value[0]`);
    validateScalarValue(value[1], fieldDef, field, `${path}.value[1]`);
    return;
  }

  validateScalarValue(value, fieldDef, field, `${path}.value`);
};

const compileOperator = (
  col: FilterFieldDefinition['column'],
  operator: FilterOperator,
  value: unknown,
  fieldType: FilterFieldType
): SQL => {
  switch (operator) {
    case 'eq':
      return sql`${col} = ${value}`;
    case 'neq':
      return sql`${col} != ${value}`;
    case 'contains':
      return sql`${col} ILIKE ${`%${escapeIlikePattern(String(value))}%`}`;
    case 'notContains':
      return sql`${col} NOT ILIKE ${`%${escapeIlikePattern(String(value))}%`}`;
    case 'startsWith':
      return sql`${col} ILIKE ${`${escapeIlikePattern(String(value))}%`}`;
    case 'endsWith':
      return sql`${col} ILIKE ${`%${escapeIlikePattern(String(value))}`}`;
    case 'gt':
      return sql`${col} > ${value}`;
    case 'gte':
      return sql`${col} >= ${value}`;
    case 'lt':
      return sql`${col} < ${value}`;
    case 'lte':
      return sql`${col} <= ${value}`;
    case 'between': {
      const [min, max] = value as [unknown, unknown];
      return sql`${col} BETWEEN ${min} AND ${max}`;
    }
    case 'in': {
      const values = value as unknown[];
      const list = sql.join(
        values.map((v) => sql`${v}`),
        sql`, `
      );
      return sql`${col} IN (${list})`;
    }
    case 'notIn': {
      const values = value as unknown[];
      const list = sql.join(
        values.map((v) => sql`${v}`),
        sql`, `
      );
      return sql`${col} NOT IN (${list})`;
    }
    case 'isEmpty':
      return fieldType === 'text' ? sql`(${col} IS NULL OR ${col} = '')` : sql`${col} IS NULL`;
    case 'isNotEmpty':
      return fieldType === 'text'
        ? sql`(${col} IS NOT NULL AND ${col} != '')`
        : sql`${col} IS NOT NULL`;
    default:
      throw new BadRequestException(
        `Unsupported operator '${operator}'`,
        'FILTER_UNSUPPORTED_OPERATOR'
      );
  }
};

const compileRule = (rule: FilterRule, registry: FilterRegistry, path: string): SQL => {
  const fieldDef = registry[rule.field];
  if (!fieldDef) {
    throw new BadRequestException(`Unknown filter field '${rule.field}'`, 'FILTER_UNKNOWN_FIELD', {
      path: `${path}.field`,
      allowedFields: Object.keys(registry),
    });
  }

  const allowedOps = OPERATORS_BY_FIELD_TYPE[fieldDef.type];
  if (!allowedOps.includes(rule.operator)) {
    throw new BadRequestException(
      `Operator '${rule.operator}' is not valid for ${fieldDef.type} field '${rule.field}'`,
      'FILTER_INVALID_OPERATOR',
      { path: `${path}.operator`, allowedOperators: [...allowedOps] }
    );
  }

  validateRuleValue(rule, fieldDef, path);

  return compileOperator(fieldDef.column, rule.operator, rule.value, fieldDef.type);
};

const compileNode = (node: FilterNode, registry: FilterRegistry, path: string): SQL | undefined => {
  if (node.kind === 'rule') {
    return compileRule(node, registry, path);
  }

  const compiled = node.children
    .map((child, i) => compileNode(child, registry, `${path}.children[${i}]`))
    .filter((c): c is SQL => c !== undefined);

  if (compiled.length === 0) return undefined;
  if (compiled.length === 1) return compiled[0];

  return node.op === 'and' ? and(...compiled) : or(...compiled);
};

const escapeIlikePattern = (value: string): string =>
  value.replace(/[%_\\]/g, (char) => `\\${char}`);

const buildSearchCondition = (searchTerm: string, registry: FilterRegistry): SQL | undefined => {
  const searchableColumns = Object.values(registry)
    .filter((def) => def.searchable)
    .map((def) => def.column);

  if (searchableColumns.length === 0) return undefined;

  const words = searchTerm
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return undefined;

  const wordConditions = words.map((word) => {
    const pattern = `%${escapeIlikePattern(word)}%`;
    const columnConditions = searchableColumns.map((col) => sql`${col} ILIKE ${pattern}`);
    return or(...columnConditions);
  });

  if (wordConditions.length === 1) return wordConditions[0];
  return and(...wordConditions);
};

export const compileFilteredQuery = (
  registry: FilterRegistry,
  query: FilterableQuery,
  baseConditions: SQL[] = []
): CompiledFilterResult => {
  const conditions = [...baseConditions];

  if (query.filter) {
    const filterNode = parseFilterParam(query.filter);
    if (filterNode) {
      validateDepth(filterNode, 0, 'filter');
      const ruleCount = countRules(filterNode);
      if (ruleCount > FILTER.MAX_RULES) {
        throw new BadRequestException(
          `Filter contains ${ruleCount} rules, exceeding maximum of ${FILTER.MAX_RULES}`,
          'FILTER_MAX_RULES_EXCEEDED'
        );
      }
      const compiled = compileNode(filterNode, registry, 'filter');
      if (compiled) conditions.push(compiled);
    }
  }

  if (query.search) {
    const searchCondition = buildSearchCondition(query.search, registry);
    if (searchCondition) conditions.push(searchCondition);
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const sortBy = query.sortBy ?? 'createdAt';
  const sortFieldDef = registry[sortBy];

  const orderBy: SQL[] = [];
  if (sortFieldDef?.column) {
    const direction = query.sortOrder === 'asc' ? asc : desc;
    orderBy.push(direction(sortFieldDef.column));
  }

  return { where, orderBy };
};

export const buildSimpleConditions = (
  registry: FilterRegistry,
  params: Record<string, unknown>
): SQL[] => {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([field, value]) => {
      const fieldDef = registry[field];
      if (!fieldDef) return undefined;
      return sql`${fieldDef.column} = ${value}`;
    })
    .filter((c): c is SQL => c !== undefined);
};

export const getFilterMetadata = (registry: FilterRegistry): FilterMetadataField[] => {
  return Object.entries(registry).map(([field, def]) => ({
    field,
    type: def.type,
    operators: OPERATORS_BY_FIELD_TYPE[def.type],
    ...(def.enumValues ? { enumValues: def.enumValues } : {}),
    sortable: def.sortable ?? false,
    searchable: def.searchable ?? false,
  }));
};
