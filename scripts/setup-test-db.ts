import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const setupTestDb = async () => {
  const testDbUrl = process.env.TEST_DATABASE_URL;

  if (!testDbUrl) {
    console.error('TEST_DATABASE_URL must be set');
    process.exit(1);
  }

  console.info('Setting up test database...');

  const client = postgres(testDbUrl, { max: 1 });
  const db = drizzle(client);

  try {
    console.info('Running migrations...');
    await migrate(db, { migrationsFolder: './src/db/migrations' });
    console.info('Migrations completed successfully!');
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    if (errorMessage.includes('already exists') || errorMessage.includes('does not exist')) {
      console.info('Migrations already applied or tables exist');
    } else {
      console.error('Test database setup failed:', errorMessage);
      process.exit(1);
    }
  } finally {
    await client.end();
  }

  process.exit(0);
};

setupTestDb();
