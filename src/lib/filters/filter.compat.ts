import { and, eq, ilike, or, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

export interface BaseQueryFilters {
  search?: string;
  [key: string]: unknown;
}

export const buildSearchCondition = (
  searchTerm: string | undefined,
  columns: PgColumn[]
): SQL | undefined => {
  if (!searchTerm || columns.length === 0) return undefined;
  const words = searchTerm
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) return undefined;
  const wordConditions = words.map((word) => {
    const escaped = word.replace(/[%_\\]/g, (char) => `\\${char}`);
    const searchPattern = `%${escaped}%`;
    const columnConditions = columns.map((col) => ilike(col, searchPattern));
    return or(...columnConditions);
  });
  if (wordConditions.length === 1) return wordConditions[0];
  return and(...wordConditions);
};

export const buildFilterConditions = <T extends Record<string, unknown>>(
  filters: T,
  columnMap: Partial<Record<keyof T, PgColumn>>
): SQL[] => {
  const conditions: SQL[] = [];

  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null) continue;

    const column = columnMap[key as keyof T];
    if (!column) continue;

    if (typeof value === 'boolean' || typeof value === 'string' || typeof value === 'number') {
      conditions.push(eq(column, value));
    }
  }

  return conditions;
};

export const combineConditions = (...conditions: (SQL | undefined)[]): SQL | undefined => {
  const validConditions = conditions.filter((c): c is SQL => c !== undefined);

  if (validConditions.length === 0) return undefined;
  if (validConditions.length === 1) return validConditions[0];

  return and(...validConditions);
};
