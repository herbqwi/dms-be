import { ConflictException, InternalServerErrorException } from './exceptions';

interface PostgresError {
  code?: string;
  constraint_name?: string;
  detail?: string;
}

const extractPostgresError = (error: unknown): PostgresError | null => {
  if (error instanceof Error && 'cause' in error) {
    const cause = error.cause as PostgresError;
    if (cause?.code) return cause;
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return error as PostgresError;
  }
  return null;
};

const POSTGRES_ERROR_CODES = {
  UNIQUE_VIOLATION: '23505',
  FOREIGN_KEY_VIOLATION: '23503',
  NOT_NULL_VIOLATION: '23502',
  CHECK_VIOLATION: '23514',
} as const;

type ConstraintFieldMap = Record<string, string>;

export const handleDuplicateKeyError = (
  error: unknown,
  constraintFieldMap: ConstraintFieldMap
): never => {
  const pgError = extractPostgresError(error);

  if (pgError?.code === POSTGRES_ERROR_CODES.UNIQUE_VIOLATION) {
    const constraintName = pgError.constraint_name || '';

    for (const [constraintPattern, field] of Object.entries(constraintFieldMap)) {
      if (constraintName.includes(constraintPattern)) {
        throw ConflictException.duplicateField(field);
      }
    }

    const detailMatch = pgError.detail?.match(/Key \((\w+)\)/);
    if (detailMatch?.[1]) {
      throw ConflictException.duplicateField(detailMatch[1]);
    }

    throw new ConflictException('Duplicate entry', 'DUPLICATE_ENTRY');
  }

  throw error;
};

export const handleForeignKeyError = (error: unknown, entityName: string): never => {
  const pgError = extractPostgresError(error);

  if (pgError?.code === POSTGRES_ERROR_CODES.FOREIGN_KEY_VIOLATION) {
    throw new ConflictException(
      `Cannot delete ${entityName}: it is referenced by other records`,
      'FOREIGN_KEY_CONSTRAINT'
    );
  }

  throw error;
};

export const wrapDatabaseError = <T>(
  operation: () => Promise<T>,
  constraintFieldMap?: ConstraintFieldMap
): Promise<T> => {
  return operation().catch((error) => {
    if (constraintFieldMap) {
      handleDuplicateKeyError(error, constraintFieldMap);
    }

    const pgError = extractPostgresError(error);
    if (pgError?.code?.startsWith('23')) {
      throw new InternalServerErrorException('Database constraint violation', 'DATABASE_ERROR');
    }

    throw error;
  });
};
