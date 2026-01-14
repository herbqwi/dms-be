---
name: Fix treatment_procedure dentist_id
overview: Fix POST /api/v1/treatment-plans failing because the DB table `treatment_procedure` is missing the `dentist_id` column, while the Drizzle schema/service inserts it.
todos:
  - id: inspect-generated-migration
    content: Generate migration adding treatment_procedure.dentist_id + index + FK
    status: completed
  - id: apply-migration
    content: Run db:migrate to update local database schema
    status: completed
  - id: verify-fe-flow
    content: Re-test create treatment plan from FE
    status: completed
  - id: run-regression-tests
    content: Run targeted integration tests for treatment plans
    status: completed
isProject: false
---

## Root cause

- Backend code inserts `dentist_id` into `treatment_procedure` (see `createTreatmentPlan()` in [C:/Development/Others/dms-be/src/api/v1/treatment-plans/treatment-plans.service.ts](C:/Development/Others/dms-be/src/api/v1/treatment-plans/treatment-plans.service.ts)).
- But your migrations / DB state do **not** have that column:
- `treatment_procedure` is created without `dentist_id` in [C:/Development/Others/dms-be/src/db/migrations/0008_absurd_purifiers.sql](C:/Development/Others/dms-be/src/db/migrations/0008_absurd_purifiers.sql).
- The latest Drizzle snapshot [C:/Development/Others/dms-be/src/db/migrations/meta/0019_snapshot.json](C:/Development/Others/dms-be/src/db/migrations/meta/0019_snapshot.json) still shows no `dentist_id` column.
- Meanwhile, the current schema expects it (`treatmentProcedure.dentistId: uuid('dentist_id')...`) in [C:/Development/Others/dms-be/src/db/schema/treatment-plans.schema.ts](C:/Development/Others/dms-be/src/db/schema/treatment-plans.schema.ts).

## Fix approach

- Bring the DB/migrations in sync with the Drizzle schema by adding `treatment_procedure.dentist_id` (nullable) with FK → `dentist(id)` `ON DELETE SET NULL`, plus the `treatment_procedure_dentist_idx` index.

## Implementation steps (what I’ll do after you accept)

- Generate a new Drizzle migration from the current schema:
- Run `bun run db:generate` in `C:/Development/Others/dms-be`.
- Verify the generated `0020_*.sql` contains:
- `ALTER TABLE "treatment_procedure" ADD COLUMN "dentist_id" uuid;`
- FK constraint to `dentist(id)` with `ON DELETE set null`
- `CREATE INDEX "treatment_procedure_dentist_idx" ... ("dentist_id")`
- Apply migrations to your dev DB:
- Run `bun run db:migrate`.
- Verify the original flow:
- Retry creating a treatment plan from FE and ensure `POST /api/v1/treatment-plans` returns 201 and procedures are created.
- Regression checks:
- Run `bun test tests/integration/treatment-plans.test.ts` (and any other failing tests) to ensure DB changes don’t break existing behavior.

## Notes

- This keeps the existing API contract intact (`dentistId` is already part of procedure schemas), instead of removing dentist assignment from procedures.
