import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { closeDatabaseConnection } from '../src/db';
import { createTestDb } from './helpers/test-db';
import { afterAll, beforeAll } from 'bun:test';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'error';

  const testDb = createTestDb();
  try {
    await migrate(testDb.db, { migrationsFolder: './src/db/migrations' });
  } catch (error) {
    if (error instanceof Error && !error.message.includes('already exists')) {
      console.error('Migration failed:', error.message);
    }
  }
  await testDb.client.end();
});

afterAll(async () => {
  await closeDatabaseConnection();
});
