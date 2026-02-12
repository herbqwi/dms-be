import type { SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

import type { FilterFieldType, FilterOperator } from './filter.constants';

export interface FilterFieldDefinition {
  type: FilterFieldType;
  column: PgColumn | SQL;
  enumValues?: readonly string[];
  searchable?: boolean;
  sortable?: boolean;
}

export type FilterRegistry = Record<string, FilterFieldDefinition>;

export interface FilterGroup {
  kind: 'group';
  op: 'and' | 'or';
  children: FilterNode[];
}

export interface FilterRule {
  kind: 'rule';
  field: string;
  operator: FilterOperator;
  value?: unknown;
}

export type FilterNode = FilterGroup | FilterRule;

export interface FilterableQuery {
  search?: string;
  filter?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface CompiledFilterResult {
  where: SQL | undefined;
  orderBy: SQL[];
}

export interface FilterMetadataField {
  field: string;
  type: FilterFieldType;
  operators: readonly FilterOperator[];
  enumValues?: readonly string[];
  sortable: boolean;
  searchable: boolean;
}
