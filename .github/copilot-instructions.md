# GitHub Copilot Instructions for DMS Project

## Architecture Overview

DMS is a multi-tenant dental clinic management system built with:

- **Runtime**: Bun (v1.0+) - used for dev server, testing, and production
- **Framework**: Hono with OpenAPI - modular feature-based routing via registry pattern
- **Database**: PostgreSQL + Drizzle ORM - schema-first with migrations
- **Authentication**: Better Auth - handles all auth operations, mounted at `/api/auth/*`
- **Multi-tenancy**: Session-based active clinic context (no JWT, no manual switching in code)

### Key Architectural Decisions

**Feature Module Registry** (`src/api/v1/registry.ts`):

- Protected features require `Database` injection: `routes: (db: Database) => OpenAPIHono`
- Public features return routes directly: `routes: () => OpenAPIHono`
- Each feature defines `name`, `path`, and `requiresAuth` flag
- Central registration point for all v1 API features

**Global Middleware Chain** (`src/index.ts`):

- Security headers → Request ID → Timing → Logging → CORS → ETag
- Rate limiting on `/api/auth/*` only (15min window, 100 requests)
- Session extraction middleware populates `user`, `session`, `activeClinicId` in context
- Better Auth handler intercepts `/api/auth/*` before reaching business routes

**Multi-Clinic Context Flow**:

1. User authenticates via Better Auth → session created with `activeClinicId: null`
2. User creates/switches clinic → `ClinicSwitchService` updates session's `activeClinicId`
3. Subsequent requests automatically have `c.get('activeClinicId')` available
4. Business logic filters by `activeClinicId` where applicable (appointments, patients, etc.)

## Code Style & Standards

- Write production-ready code with NO comments (code is self-documenting)
- NO console.log, NO eslint-disable comments - fix issues properly
- TypeScript strict mode - all types explicit, no `any`
- Services accept `db: Database` as constructor param for testability
- Feature-specific helpers centralize repeated logic (access checks, duplicate errors)

## Authentication with Better Auth

**Never implement custom auth** - all handled by Better Auth library:

```typescript
// ❌ WRONG - Never do manual auth
const hashedPassword = await bcrypt.hash(password, 10);
await db.insert(user).values({ email, password: hashedPassword });

// ✅ CORRECT - Let Better Auth handle it
// Users register via POST /api/auth/sign-up/email
// Login via POST /api/auth/sign-in/email
// Better Auth handles password hashing, session cookies, etc.
```

**Protecting Routes**:

```typescript
import { requireAuth } from '../../../middlewares/auth';
app.use('*', requireAuth); // Throws 401 if no session
```

**Accessing User Context**:

```typescript
const user = c.get('user'); // User object or null
const session = c.get('session'); // Session object or null
const clinicId = c.get('activeClinicId'); // Active clinic UUID or null
```

## Multi-Clinic Context Pattern

**How Active Clinic Works**:

1. Better Auth session table has `activeClinicId` field (added via migration)
2. Global middleware in `src/index.ts` extracts it from session → sets `c.set('activeClinicId', ...)`
3. Business routes read via `c.get('activeClinicId')` - no manual parsing
4. `ClinicSwitchService.switchClinic()` updates session in DB - persists across requests

**When to Filter by Active Clinic**:

- Appointments, patients, staff, inventory → filter by `activeClinicId`
- Clinics list, user profile → show all accessible clinics (don't filter)
- Branches → filter by clinic, then check active clinic access

**Example**:

```typescript
// ✅ Correct pattern
const activeClinicId = c.get('activeClinicId');
if (!activeClinicId) {
  throw new BadRequestException('No active clinic selected');
}
const appointments = await db.query.appointment.findMany({
  where: eq(appointment.clinicId, activeClinicId),
});
```

## API Development Pattern

**File Structure per Feature** (see `src/api/v1/clinics/` for reference):

```
feature/
  feature.schema.ts     # Zod validation schemas
  feature.openapi.ts    # OpenAPI route definitions
  feature.routes.ts     # Route handlers
  feature.service.ts    # Business logic (optional - can inline in routes)
  feature.helpers.ts    # Reusable access checks & error handlers
  index.ts              # Exports
```

**Schema File** - Input validation & response types:

```typescript
import { z } from 'zod';
import { timestampsSchema, createPaginatedResponseSchema } from '../../../lib/schema-helpers';

export const createItemSchema = z.object({
  name: z.string().min(2).max(255),
});

export const itemResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  ...timestampsSchema, // Adds createdAt/updatedAt as strings
});

export const itemListResponseSchema = createPaginatedResponseSchema(itemResponseSchema);
```

**OpenAPI File** - Route definitions:

```typescript
import { createRoute } from '@hono/zod-openapi';
import { paginationQuerySchema } from '../../../lib/pagination';

export const listItemsRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['Items'],
  request: { query: paginationQuerySchema },
  responses: {
    200: { content: { 'application/json': { schema: itemListResponseSchema } } },
  },
  security: [{ cookieAuth: [] }],
});
```

**Routes File** - Wire everything together:

```typescript
export const itemsRoutes = (db: Database) => {
  const app = new OpenAPIHono<{ Variables: AppVariables }>();
  app.use('*', requireAuth);

  app.openapi(listItemsRoute, async (c) => {
    const user = c.get('user');
    const { page, limit } = c.req.valid('query');
    const items = await db.query.item.findMany({ where: ... });
    const serialized = items.map(serializeModel);
    return c.json(createPaginatedResponse(serialized, total, page, limit), 200);
  });

  return app;
};
```

## Database with Drizzle ORM

**Schema Definition** (`src/db/schema/*.schema.ts`):

```typescript
import { pgTable, uuid, text, index, unique } from 'drizzle-orm/pg-core';
import { timestamps } from './helpers';

export const item = pgTable(
  'item',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    clinicId: uuid('clinic_id')
      .notNull()
      .references(() => clinic.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    ...timestamps, // ALWAYS include this spread
  },
  (table) => [
    index('item_clinic_idx').on(table.clinicId),
    unique('item_clinic_name_unique').on(table.clinicId, table.name),
  ]
);

export type Item = typeof item.$inferSelect;
export type NewItem = typeof item.$inferInsert;
```

**Converting to API Response**:

```typescript
import { serializeModel } from '../../../db/serializers';

// ✅ CORRECT - Converts Date objects to ISO UTC strings
const item = await db.query.item.findFirst({ where: ... });
return c.json(serializeModel(item), 200);

// ❌ WRONG - Returns Date objects (not JSON serializable properly)
return c.json(item, 200);
```

**Migration Workflow**:

```bash
# 1. Edit schema files in src/db/schema/
# 2. Generate migration
bun run db:generate
# 3. Apply to database
bun run db:migrate
# 4. Check schema visually
bun run db:studio
```

**Database Injection Pattern**:

```typescript
// Routes file
export const itemsRoutes = (db: Database) => {
  const service = new ItemsService(db); // Inject db for testability
  // ...
};

// Service class
export class ItemsService {
  constructor(private db: Database) {}
  // Now testable - can inject mock db
}
```

## Date & Time with date-fns

**ALWAYS use UTC** - All utilities in `src/lib/timestamps.ts`:

```typescript
import { getCurrentUTC, toUTC, parseUTC } from '../../../lib/timestamps';

// ✅ CORRECT - Use UTC utilities
const now = getCurrentUTC(); // Returns ISO UTC string
const converted = toUTC(new Date()); // Date → ISO UTC string
const parsed = parseUTC('2024-01-01T00:00:00.000Z'); // ISO → Date

// ❌ WRONG - Never use these
const now = new Date().toISOString(); // Don't do this
const date = new Date(); // Avoid raw Date objects
```

**Timestamp Flow**:

1. DB stores as `timestamp` type with `mode: 'date'` (Drizzle returns Date objects)
2. `serializeModel()` converts Date → ISO UTC strings using `addTimestamps()`
3. API returns ISO strings to frontend
4. Frontend displays in user's local timezone

**Error Timestamps**:

```typescript
import { getCurrentUTC } from '../lib/timestamps';

return c.json(
  {
    error: { message: 'Not found', code: 'NOT_FOUND', status: 404 },
    timestamp: getCurrentUTC(), // Always use this
  },
  404
);
```

## Pagination (Page-Based)

**CRITICAL: Always paginate at the database level, NEVER in memory**

**CRITICAL: Always use `Promise.all()` for parallel query execution**

Use centralized utilities from `src/lib/pagination.ts`:

```typescript
import { count } from 'drizzle-orm';
import { calculateOffset, createPaginatedResponse, paginationQuerySchema } from '../../../lib/pagination';

// OpenAPI spec
export const listRoute = createRoute({
  request: { query: paginationQuerySchema }, // Adds page & limit params
  responses: {
    200: { content: { 'application/json': { schema: itemListResponseSchema } } },
  },
});

// ✅ CORRECT - Database-level pagination with parallel queries
app.openapi(listRoute, async (c) => {
  const { page, limit } = c.req.valid('query');
  const offset = calculateOffset(page, limit);

  const [items, totalResult] = await Promise.all([
    db.query.item.findMany({
      where: eq(item.clinicId, clinicId),
      limit,
      offset
    }),
    db.select({ count: count() })
      .from(item)
      .where(eq(item.clinicId, clinicId)),
  ]);

  const serialized = items.map(serializeModel);
  const total = totalResult[0]?.count ?? 0;
  return c.json(createPaginatedResponse(serialized, total, page, limit), 200);
});

// ❌ WRONG - Never fetch all records then paginate in memory
const allItems = await db.query.item.findMany({ where: ... });
return paginateArray(allItems, page, limit); // BAD: loads all records into memory

// ❌ WRONG - Never run queries sequentially when they can run in parallel
const items = await db.query.item.findMany({ ... });     // Wait for this
const [totalResult] = await db.select({ count: ... });   // Then wait for this
// This doubles your response time!
```

**Response Format**:

```json
{
  "data": [...],
  "meta": {
    "total": 100,
    "page": 1,
    "limit": 50,
    "totalPages": 2,
    "hasNextPage": true,
    "hasPrevPage": false
  }
}
```

## Zod Schema Patterns

**Response Schemas** - Always include timestamps:

```typescript
import { timestampsSchema, createPaginatedResponseSchema } from '../../../lib/schema-helpers';

export const itemResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  ...timestampsSchema, // Spread for createdAt/updatedAt strings
});

export const itemListResponseSchema = createPaginatedResponseSchema(itemResponseSchema);
```

**Input Sanitization** - Remove HTML/JS from user text:

```typescript
const sanitizedString = (minLength?: number, maxLength?: number) => {
  let schema = z.string();
  if (minLength) schema = schema.min(minLength);
  if (maxLength) schema = schema.max(maxLength);
  return schema.transform((str) => str.replace(/<[^>]*>/g, '').trim());
};

export const createSchema = z.object({
  name: sanitizedString(2, 255), // Auto-strips HTML tags
});
```

## Access Control & Feature Helpers

**Always centralize repeated logic** in `*.helpers.ts` files:

```typescript
// src/api/v1/clinics/clinics.helpers.ts
export const checkClinicAccess = async (
  db: Database,
  clinicId: string,
  userId: string,
  requireOwner = false
): Promise<{ isOwner: boolean; isMember: boolean }> => {
  const clinic = await db.query.clinic.findFirst({
    where: eq(clinic.id, clinicId),
  });

  if (!clinic) throw new NotFoundException('Clinic not found');

  const isOwner = clinic.ownerId === userId;
  if (requireOwner && !isOwner) {
    throw new ForbiddenException('Only the owner can perform this action');
  }

  // Check membership if not owner...
};

export const handleDuplicateError = (error: unknown): never => {
  if (error instanceof Error && error.message.includes('duplicate key')) {
    throw new ConflictException('A clinic with this name already exists');
  }
  throw error;
};
```

**Usage in Service**:

```typescript
// ✅ Reuse helpers - don't duplicate logic
export class ClinicsService {
  async updateClinic(userId: string, clinicId: string, input: UpdateInput) {
    await checkClinicAccess(this.db, clinicId, userId, true);  // Require owner
    try {
      const [updated] = await this.db.update(clinic)...;
      return serializeModel(updated);
    } catch (error) {
      return handleDuplicateError(error);  // Centralized error handling
    }
  }
}
```

## Error Handling Pattern

**Custom Exceptions** (`src/lib/exceptions.ts`):

```typescript
import { NotFoundException, ForbiddenException, ConflictException } from '../../../lib/exceptions';

// Throw semantic exceptions - middleware converts to HTTP responses
if (!resource) throw new NotFoundException('Resource not found');
if (!hasAccess) throw new ForbiddenException('Access denied');
if (duplicate) throw new ConflictException('Already exists');
```

**Global Error Handler** (`src/middlewares/error-handler.ts`):

- Catches all exceptions and returns JSON with `error`, `timestamp`, `path`
- Uses `getCurrentUTC()` for consistent timestamp format
- Development mode includes stack traces, production hides internal details

## Developer Workflows

**Starting Development**:

```bash
bun install              # Install dependencies (Bun required)
bun run dev             # Start dev server with hot reload
bun run db:studio       # Open Drizzle Studio to inspect database
```

**Database Changes**:

```bash
# 1. Edit schema files in src/db/schema/
# 2. Generate migration SQL
bun run db:generate
# 3. Review generated SQL in src/db/migrations/
# 4. Apply to database
bun run db:migrate
```

**Testing**:

```bash
bun test                # Run all tests
bun test --watch        # Watch mode
bun test --coverage     # Generate coverage report
```

**Code Quality**:

```bash
bun run lint            # Check for linting errors
bun run type-check      # TypeScript type checking
bun run check           # Run all checks (lint + type-check + format)
```

**Production Deployment**:

```bash
bun run docker:build    # Build Docker image
bun run docker:prod     # Start production containers
```

## Project Structure

```
src/
  api/v1/
    registry.ts              # Central feature registration
    {feature}/
      {feature}.schema.ts     # Zod validation schemas
      {feature}.openapi.ts    # OpenAPI route definitions
      {feature}.routes.ts     # Route handlers (inject db)
      {feature}.service.ts    # Business logic (optional)
      {feature}.helpers.ts    # Reusable access checks & error handlers
      index.ts                # Exports
  config/
    auth.ts                  # Better Auth configuration
    env.ts                   # Environment validation with Zod
    logger.ts                # Winston logger setup
  db/
    schema/
      helpers.ts             # Reusable Drizzle fields (timestamps)
      {feature}.schema.ts    # Table definitions
    serializers.ts           # Model → API response converters
    migrate.ts               # Migration runner
  lib/
    timestamps.ts            # UTC date utilities (date-fns)
    pagination.ts            # Page-based pagination
    schema-helpers.ts        # Reusable Zod schemas
    exceptions.ts            # Custom HTTP exceptions
  middlewares/
    auth.ts                  # requireAuth middleware
    error-handler.ts         # Global error handler
    rate-limiter.ts          # Rate limiting config
  index.ts                   # App entry point with middleware chain
```

## Critical Rules

**Never Do**:

- Add ANY comments to code (inline, explanatory, TODO, eslint-disable, etc.)
- Manual password hashing or custom auth (Better Auth handles everything)
- Use `console.log` in production code
- Duplicate access control logic (use helpers)
- Use `new Date().toISOString()` (use `getCurrentUTC()`)
- Paginate in memory using `paginateArray()` - ALWAYS paginate at database level
- Fetch all records then filter/paginate in JavaScript - use SQL `limit` and `offset`
- Return raw DB models (always use `serializeModel()`)
- Create documentation markdown files without explicit request

**Always Do**:

- Use Better Auth for all authentication
- Validate inputs with Zod schemas
- Use `...timestamps` spread in Drizzle schemas
- Use `timestampsSchema` in Zod response schemas
- Use `serializeModel()` to convert DB models to API responses
- Use `paginationQuerySchema` for paginated endpoints
- Create feature-specific helpers (`*.helpers.ts`) for repeated logic
- Inject `db: Database` as constructor param for testability
- Throw semantic exceptions (`NotFoundException`, `ForbiddenException`, etc.)
- **ALWAYS paginate at the database level using `limit` and `offset`**

## Testing Checklist

Verify these instructions by asking:

- "What authentication system should I use?" → Better Auth only
- "How do I access the active clinic?" → `c.get('activeClinicId')`
- "How do I handle timestamps?" → `getCurrentUTC()` from `src/lib/timestamps.ts`
- "How do I implement pagination?" → Database-level with `calculateOffset()`, `limit`, `offset`, and `createPaginatedResponse()`
- "How do I convert DB models to API responses?" → `serializeModel()`
- "Should I paginate in memory?" → NO! Always use database-level pagination
- "Should I create an AUTH_GUIDE.md?" → No, unless explicitly requested
