import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const DEFAULT_TEST_DB_URL = 'postgresql://dms_user:dms_password@localhost:5433/dms_test_db';

const parseDbUrl = (url: string) => {
  const parsed = new URL(url);
  const dbName = parsed.pathname.slice(1); // Remove leading slash
  const baseUrl = `${parsed.protocol}//${parsed.username}:${parsed.password}@${parsed.host}/postgres`;
  return { dbName, baseUrl };
};

const setupTestDb = async () => {
  const testDbUrl = process.env.TEST_DATABASE_URL || DEFAULT_TEST_DB_URL;

  console.info('Setting up test database...');
  console.info(`Using database URL: ${testDbUrl.replace(/:[^:@]+@/, ':****@')}`);

  const { dbName, baseUrl } = parseDbUrl(testDbUrl);

  // Step 1: Connect to postgres (default db) to create the test database
  console.info(`Creating database "${dbName}" if it doesn't exist...`);
  const adminClient = postgres(baseUrl, { max: 1 });

  try {
    // Check if database exists
    const result = await adminClient`
      SELECT 1 FROM pg_database WHERE datname = ${dbName}
    `;

    if (result.length === 0) {
      // Database doesn't exist, create it
      await adminClient.unsafe(`CREATE DATABASE "${dbName}"`);
      console.info(`Database "${dbName}" created successfully!`);
    } else {
      console.info(`Database "${dbName}" already exists.`);
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error('Failed to create database:', errorMessage);
    await adminClient.end();
    process.exit(1);
  }

  await adminClient.end();

  // Step 2: Connect to the test database and run migrations
  console.info('Connecting to test database...');
  const client = postgres(testDbUrl, { max: 1 });
  const db = drizzle(client);

  try {
    console.info('Running migrations...');
    await migrate(db, { migrationsFolder: './src/db/migrations' });
    console.info('Migrations completed successfully!');
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (errorMessage.includes('already exists')) {
      console.info('Migrations already applied or tables exist');
    } else {
      console.error('Test database setup failed:', errorMessage);
      await client.end();
      process.exit(1);
    }
  } finally {
    await client.end();
  }

  console.info('Test database setup complete!');
  process.exit(0);
};

setupTestDb();
