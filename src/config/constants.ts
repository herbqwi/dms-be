export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  BAD_GATEWAY: 502,
  SERVICE_UNAVAILABLE: 503,
} as const;

export const ERROR_CODES = {
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  CONFLICT: 'CONFLICT',
  UNPROCESSABLE_ENTITY: 'UNPROCESSABLE_ENTITY',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
  BAD_GATEWAY: 'BAD_GATEWAY',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
} as const;

export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 50,
  MAX_LIMIT: 100,
  MIN_LIMIT: 1,
} as const;

export const RATE_LIMIT = {
  WINDOW_MS: 15 * 60 * 1000,
  MAX_REQUESTS: 100,
} as const;

export const VALIDATION = {
  USER: {
    NAME_MIN_LENGTH: 2,
    NAME_MAX_LENGTH: 255,
    EMAIL_MAX_LENGTH: 255,
    PHONE_MIN_LENGTH: 10,
    PHONE_MAX_LENGTH: 20,
  },
} as const;

export const CACHE_TTL = {
  SHORT: 60,
  MEDIUM: 300,
  LONG: 3600,
  DAY: 86400,
} as const;

export const SUCCESS_MESSAGES = {
  USER_CREATED: 'User created successfully',
  USER_UPDATED: 'User updated successfully',
  USER_DELETED: 'User deleted successfully',
  USER_RETRIEVED: 'User retrieved successfully',
  USERS_RETRIEVED: 'Users retrieved successfully',
  BRANCH_CREATED: 'Branch created successfully',
  BRANCH_UPDATED: 'Branch updated successfully',
  BRANCH_DELETED: 'Branch deleted successfully',
} as const;

export const ERROR_MESSAGES = {
  USER_NOT_FOUND: 'User not found',
  USER_ALREADY_EXISTS: 'User with this email already exists',
  INVALID_CREDENTIALS: 'Invalid credentials',
  INVALID_ID: 'Invalid ID',
  VALIDATION_FAILED: 'Validation failed',
  INTERNAL_ERROR: 'Internal server error',
  ROUTE_NOT_FOUND: 'Route not found',
  DATABASE_CONNECTION_FAILED: 'Database connection failed',
  ACCESS_FORBIDDEN: 'Access forbidden',
  UNPROCESSABLE_ENTITY: 'Unprocessable entity',
  TOO_MANY_REQUESTS: 'Too many requests',
  SERVICE_UNAVAILABLE: 'Service unavailable',
  NO_ACTIVE_ORGANIZATION: 'No active organization selected. Please select an organization first.',
  RESOURCE_NOT_FOUND: 'Resource not found',
  DUPLICATE_RESOURCE: 'Resource already exists',
  BRANCH_NOT_FOUND: 'Branch not found',
  BRANCH_ACCESS_DENIED: 'You do not have access to this branch',
  BRANCH_NAME_DUPLICATE: 'A branch with this name already exists in this organization',
  BRANCH_CODE_DUPLICATE: 'A branch with this code already exists in this organization',
  BRANCH_CREATE_FAILED: 'Failed to create branch',
  BRANCH_UPDATE_FAILED: 'Failed to update branch',
  BRANCH_DELETE_MAIN_ONLY: 'Cannot delete the only main branch',
} as const;

export const DATABASE = {
  MAX_CONNECTIONS: 10,
  IDLE_TIMEOUT: 20,
  CONNECT_TIMEOUT: 10,
} as const;

export const ORGANIZATION = {
  MAX_PER_USER: 10,
  MAX_MEMBERS: 100,
  INVITATION_EXPIRES_IN: 48 * 60 * 60,
} as const;

export const BRANCH = {
  NAME_MIN_LENGTH: 2,
  NAME_MAX_LENGTH: 255,
  CODE_MIN_LENGTH: 2,
  CODE_MAX_LENGTH: 50,
  PHONE_MAX_LENGTH: 20,
  ADDRESS_MAX_LENGTH: 500,
  CITY_MAX_LENGTH: 100,
  STATE_MAX_LENGTH: 100,
  POSTAL_CODE_MAX_LENGTH: 20,
  COUNTRY_MAX_LENGTH: 100,
} as const;
