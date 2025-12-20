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

export const PATIENT = {
  NAME_MIN_LENGTH: 1,
  NAME_MAX_LENGTH: 100,
  CUSTOM_ID_MAX_LENGTH: 50,
  PHONE_MAX_LENGTH: 20,
  EMAIL_MAX_LENGTH: 255,
  ADDRESS_MAX_LENGTH: 500,
  CITY_MAX_LENGTH: 100,
  STATE_MAX_LENGTH: 100,
  POSTAL_CODE_MAX_LENGTH: 20,
  COUNTRY_MAX_LENGTH: 100,
  NOTES_MAX_LENGTH: 2000,
} as const;

export const DENTIST = {
  LICENSE_NUMBER_MAX_LENGTH: 50,
  SPECIALIZATION_MAX_LENGTH: 100,
  PHONE_MAX_LENGTH: 20,
  BIO_MAX_LENGTH: 2000,
} as const;

export const APPOINTMENT = {
  NOTES_MAX_LENGTH: 2000,
  CANCELLATION_REASON_MAX_LENGTH: 500,
} as const;

export const TREATMENT_PLAN = {
  TITLE_MIN_LENGTH: 1,
  TITLE_MAX_LENGTH: 255,
  DESCRIPTION_MAX_LENGTH: 2000,
  TOOTH_NUMBER_MAX_LENGTH: 10,
  NOTES_MAX_LENGTH: 2000,
} as const;

export const INVOICE = {
  TITLE_MIN_LENGTH: 1,
  TITLE_MAX_LENGTH: 255,
  NOTES_MAX_LENGTH: 2000,
  REFERENCE_MAX_LENGTH: 100,
} as const;

export const SUBSCRIPTION = {
  DEFAULT_TRIAL_DAYS: 14,
  MAX_TRIAL_DAYS: 30,
  GRACE_PERIOD_DAYS: 3,
  DEFAULT_CURRENCY: 'usd',
  PLANS: {
    STARTER: 'starter',
    PROFESSIONAL: 'professional',
    ENTERPRISE: 'enterprise',
  },
  LIMITS: {
    STARTER: {
      maxBranches: 1,
      maxDentists: 5,
      maxPatients: 500,
      maxAppointmentsPerMonth: 500,
      maxStorageMb: 2048,
      maxTeamMembers: 5,
    },
    PROFESSIONAL: {
      maxBranches: 3,
      maxDentists: 15,
      maxPatients: 2000,
      maxAppointmentsPerMonth: 2000,
      maxStorageMb: 10240,
      maxTeamMembers: 15,
    },
    ENTERPRISE: {
      maxBranches: -1,
      maxDentists: -1,
      maxPatients: -1,
      maxAppointmentsPerMonth: -1,
      maxStorageMb: -1,
      maxTeamMembers: -1,
    },
  },
  ACTIVE_STATUSES: ['active', 'trialing'] as const,
  CANCELLABLE_STATUSES: ['active', 'trialing', 'past_due'] as const,
} as const;

export const SUBSCRIPTION_MESSAGES = {
  PLAN_NOT_FOUND: 'Subscription plan not found',
  SUBSCRIPTION_NOT_FOUND: 'Subscription not found',
  SUBSCRIPTION_ALREADY_EXISTS: 'Organization already has an active subscription',
  SUBSCRIPTION_EXPIRED: 'Subscription has expired',
  SUBSCRIPTION_CANCELED: 'Subscription is canceled',
  SUBSCRIPTION_LIMIT_REACHED: 'Subscription limit reached',
  TRIAL_ALREADY_USED: 'Free trial has already been used for this organization',
  INVALID_PLAN_UPGRADE: 'Invalid plan upgrade',
  STRIPE_CUSTOMER_NOT_FOUND: 'Stripe customer not found',
  STRIPE_SUBSCRIPTION_NOT_FOUND: 'Stripe subscription not found',
  MANUAL_SUBSCRIPTION_ONLY: 'This subscription is managed manually',
  CANNOT_CANCEL_MANUAL: 'Cannot cancel manual subscription via Stripe',
} as const;
