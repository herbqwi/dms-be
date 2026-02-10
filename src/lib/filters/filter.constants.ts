export const FILTER_FIELD_TYPES = ['text', 'number', 'boolean', 'date', 'enum', 'uuid'] as const;

export type FilterFieldType = (typeof FILTER_FIELD_TYPES)[number];

export const FILTER_OPERATORS = [
  'eq',
  'neq',
  'contains',
  'notContains',
  'startsWith',
  'endsWith',
  'gt',
  'gte',
  'lt',
  'lte',
  'between',
  'in',
  'notIn',
  'isEmpty',
  'isNotEmpty',
] as const;

export type FilterOperator = (typeof FILTER_OPERATORS)[number];

export const OPERATORS_BY_FIELD_TYPE: Record<FilterFieldType, readonly FilterOperator[]> = {
  text: ['eq', 'neq', 'contains', 'notContains', 'startsWith', 'endsWith', 'isEmpty', 'isNotEmpty'],
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'isEmpty', 'isNotEmpty'],
  boolean: ['eq', 'neq'],
  date: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'isEmpty', 'isNotEmpty'],
  enum: ['eq', 'neq', 'in', 'notIn'],
  uuid: ['eq', 'neq', 'in', 'notIn', 'isEmpty', 'isNotEmpty'],
};

export const VALUE_LESS_OPERATORS: readonly FilterOperator[] = ['isEmpty', 'isNotEmpty'];

export const ARRAY_VALUE_OPERATORS: readonly FilterOperator[] = ['in', 'notIn'];

export const RANGE_VALUE_OPERATORS: readonly FilterOperator[] = ['between'];
