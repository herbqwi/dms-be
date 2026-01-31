import postgres from 'postgres';

const DEFAULT_TEST_DB_URL = 'postgresql://dms_user:dms_password@localhost:5433/dms_test_db';

const applyPendingMigrations = async () => {
  const testDbUrl = process.env.TEST_DATABASE_URL || DEFAULT_TEST_DB_URL;

  console.info('Applying pending migrations...');
  console.info(`Using database URL: ${testDbUrl.replace(/:[^:@]+@/, ':****@')}`);

  const client = postgres(testDbUrl, { max: 1 });

  try {
    console.info('Adding two_factor_enabled column to user table...');
    await client`ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "two_factor_enabled" boolean DEFAULT false`;

    console.info('Creating two_factor table...');
    await client`
      CREATE TABLE IF NOT EXISTS "two_factor" (
        "id" text PRIMARY KEY NOT NULL,
        "secret" text NOT NULL,
        "backup_codes" text NOT NULL,
        "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
      )
    `;

    console.info('Adding commission_rate column to dentist table...');
    await client`ALTER TABLE "dentist" ADD COLUMN IF NOT EXISTS "commission_rate" INTEGER DEFAULT 100`;

    console.info('Adding deleted_at column to dentist table...');
    await client`ALTER TABLE "dentist" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP WITH TIME ZONE`;

    console.info('Creating index on dentist.deleted_at...');
    await client`CREATE INDEX IF NOT EXISTS "dentist_deleted_at_idx" ON "dentist" ("deleted_at")`;

    console.info('Adding teeth_data column to treatment_procedure table...');
    await client`ALTER TABLE "treatment_procedure" ADD COLUMN IF NOT EXISTS "teeth_data" jsonb`;

    console.info('Adding invitation_code column to user table...');
    await client`ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "invitation_code" text UNIQUE`;

    console.info('Generating invitation codes for existing users...');
    await client`
      UPDATE "user" 
      SET "invitation_code" = upper(substring(md5(random()::text || id::text) from 1 for 6))
      WHERE "invitation_code" IS NULL
    `;

    console.info('All pending migrations applied successfully!');
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('Migration failed:', errorMessage);
    await client.end();
    process.exit(1);
  } finally {
    await client.end();
  }

  process.exit(0);
};

applyPendingMigrations();
