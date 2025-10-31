# GitHub Copilot Instructions for DMS Project

## Project Stack

- **Runtime**: Bun
- **Framework**: Hono (OpenAPI with Zod validation)
- **Database**: PostgreSQL with Drizzle ORM
- **Authentication**: Better Auth (no custom auth implementations)
- **Validation**: Zod schemas

## General Guidelines

- Write clean, production-ready code **WITHOUT ANY COMMENTS** or console logs
- **NEVER add comments** - code must be self-documenting through clear naming
- **NO inline comments, NO explanatory comments, NO TODO comments**
- **NO eslint-disable comments** - fix the issue properly instead
- Use TypeScript with strict typing
- Follow separation of concerns and clean architecture
- Keep functions small, reusable, and well-structured
- Use consistent naming conventions
- **DO NOT create markdown guide files** (AUTH_GUIDE.md, API_GUIDE.md, etc.) unless explicitly requested
- Focus on implementing features, not documentation
- Code should be self-documenting through clear naming and structure

## Authentication

- **ALWAYS use Better Auth endpoints** - mounted at `/api/auth`
- Never implement custom password hashing or manual user creation
- Better Auth handles: registration, login, logout, sessions, password hashing
- Use `requireAuth` middleware for protected routes
- Session management is automatic via HTTP-only cookies

## Multi-Clinic Context

- System supports multiple clinics per user (owner or member)
- Active clinic is stored in session table (`activeClinicId` field)
- Access active clinic via `c.get('activeClinicId')` in any route
- Global middleware loads `activeClinicId` into context from session
- Use `POST /api/v1/clinics/switch` to change active clinic
- Use `GET /api/v1/clinics/active` to get current active clinic
- Always filter data by `activeClinicId` when applicable (appointments, patients, etc.)
- When creating new clinic, DO NOT auto-set it as active - user must explicitly switch
- Validate user has access to clinic before allowing switch
- Session-based approach (no JWT) - clinic context persists across requests

## API Routes

- Use `@hono/zod-openapi` for all endpoints
- Define schemas in `*.schema.ts` files
- Define OpenAPI specs in `*.openapi.ts` files
- Implement routes in `*.routes.ts` files
- Implement business logic in `*.service.ts` files
- Always validate input with Zod schemas
- Return proper HTTP status codes

## Database

- Use Drizzle ORM with PostgreSQL
- Define schemas in `src/db/schema/` directory
- **ALWAYS use `...timestamps` spread** from `src/db/schema/helpers.ts` for createdAt/updatedAt fields
- **ALWAYS use `serializeModel()`** from `src/db/serializers.ts` to convert models to API responses
- Generate migrations with `bun run db:generate`
- Apply migrations with `bun run db:migrate`
- Use transactions for complex operations
- Always use parameterized queries (Drizzle handles this)
- **Pass database instance as dependency** - Services must accept `db: Database` parameter for testability
- Add indexes on frequently queried fields
- Use unique constraints to prevent duplicates
- Wrap related operations in transactions to prevent race conditions

## Date & Time Handling

- **ALWAYS use date-fns** for all date operations (v4.1.0)
- **ALWAYS use UTC timezone** - use `date-fns-tz` for conversion (v3.2.0)
- **ALWAYS use utilities from `src/lib/timestamps.ts`**:
  - `toUTC(date)` - Convert Date to ISO UTC string
  - `getCurrentUTC()` - Get current time in UTC
  - `parseUTC(string)` - Parse ISO string to Date
  - `addTimestamps(data)` - Add createdAt/updatedAt to object
  - `updateTimestamp(data)` - Add updatedAt to object
- All timestamps must be ISO 8601 UTC strings
- Never use `new Date().toISOString()` directly - use `getCurrentUTC()`
- Database stores timestamps as `timestamp` type with `mode: 'date'`
- Frontend receives timestamps as ISO UTC strings

## Pagination

- **ALWAYS use page-based pagination** (not offset-based)
- **ALWAYS use `paginationQuerySchema`** from `src/lib/pagination.ts` in OpenAPI specs
- **ALWAYS use `createPaginatedResponse()`** or `paginateArray()`\*\* from `src/lib/pagination.ts`
- Query parameters: `page` (default: 1) and `limit` (default: 50, max: 100)
- Response format:
  ```typescript
  {
    data: T[],
    meta: {
      total: number,
      page: number,
      limit: number,
      totalPages: number,
      hasNextPage: boolean,
      hasPrevPage: boolean
    }
  }
  ```
- Never implement custom pagination - use centralized utilities

## Zod Schemas

- **ALWAYS use `timestampsSchema`** from `src/lib/schema-helpers.ts` for createdAt/updatedAt
- **ALWAYS use `createPaginatedResponseSchema()`** for paginated responses
- Use `z.object().extend(timestampsSchema)` to add timestamps to response schemas
- Use spread syntax: `...timestampsSchema` in object definitions
- Input sanitization: Use `sanitizedString()` for user text inputs (removes HTML/JS)

## Access Control & Error Handling

- **ALWAYS use feature-specific helpers** for common operations
- Example from clinics feature (`src/api/v1/clinics/clinics.helpers.ts`):
  - `checkClinicAccess(db, clinicId, userId, requireOwner?)` - Validate clinic access
  - `handleDuplicateError(error)` - Handle unique constraint violations
- Create similar helpers for other features to avoid code duplication
- Never repeat access control logic - centralize in helpers
- Throw appropriate exceptions: `NotFoundException`, `ForbiddenException`, `ConflictException`

## Error Handling

- Use custom error classes from `src/lib/exceptions.ts`
- Always catch and handle errors properly
- Return meaningful error messages
- Use error handler middleware
- Use `getCurrentUTC()` for error timestamps

## Code Structure

```
src/
  api/v1/
    {feature}/
      {feature}.schema.ts       # Zod schemas (use timestampsSchema, createPaginatedResponseSchema)
      {feature}.openapi.ts      # OpenAPI route definitions (use paginationQuerySchema)
      {feature}.routes.ts       # Route implementations
      {feature}.service.ts      # Business logic (use serializeModel, pagination utilities)
      {feature}.helpers.ts      # Feature-specific helpers (access control, error handling)
      index.ts                  # Exports
  lib/
    timestamps.ts              # UTC date utilities (date-fns)
    pagination.ts              # Page-based pagination utilities
    schema-helpers.ts          # Reusable Zod schemas
    exceptions.ts              # Custom error classes
    index.ts                   # Exports all utilities
  db/
    schema/
      helpers.ts               # Reusable Drizzle fields (timestamps)
      {feature}.schema.ts      # Database schemas (use ...timestamps)
    serializers.ts             # Model to API response converters
```

## Never Do

- **Add ANY comments to code** (inline, explanatory, TODO, eslint-disable, etc.)
- Manual password hashing (Better Auth handles it)
- Custom auth implementations (use Better Auth)
- Console.log in production code
- Duplicate code - centralize logic
- Ignore TypeScript errors
- Skip input validation
- Create guide/documentation markdown files without explicit request
- Use `new Date().toISOString()` - use `getCurrentUTC()` instead
- Use offset-based pagination - use page-based
- Manual timestamp conversion - use `serializeModel()`
- Repeat access control checks - use helpers
- Use `z.string().datetime()` - use `z.string()` for ISO dates

## Always Do

- Use Better Auth for all authentication
- Validate all inputs with Zod
- Use proper TypeScript types
- Handle errors gracefully
- Follow the existing code structure
- Use Drizzle ORM for database operations
- Return proper HTTP status codes
- Use OpenAPI specifications for documentation
- Use date-fns for all date operations with UTC
- Use `serializeModel()` to convert DB models to API responses
- Use `paginationQuerySchema` for paginated endpoints
- Use `createPaginatedResponse()` or `paginateArray()` for pagination
- Use `...timestamps` spread in Drizzle schemas
- Use `timestampsSchema` in Zod response schemas
- Create feature-specific helpers for repeated logic

## Testing Instructions

To verify these instructions are being followed by Copilot, ask:

- "What authentication system should I use?" → Answer should mention Better Auth only
- "How do I access the active clinic?" → Answer should mention `c.get('activeClinicId')`
- "Should I create an AUTH_GUIDE.md?" → Answer should be NO unless explicitly requested
- "What's the project stack?" → Should match the list at the top of this file
- "How do I handle timestamps?" → Should mention date-fns with UTC and `getCurrentUTC()`
- "How do I implement pagination?" → Should mention page-based with `paginationQuerySchema`
- "How do I convert DB models to API responses?" → Should mention `serializeModel()`
