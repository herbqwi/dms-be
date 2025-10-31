import { afterAll, beforeAll } from 'bun:test';

import { closeDatabaseConnection } from '../src/db';
import { cleanDatabase, createTestDb } from './helpers/test-db';

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'error';
});

afterAll(async () => {
  const testDb = createTestDb();
  await cleanDatabase(testDb.db);
  await testDb.client.end();
  await closeDatabaseConnection();
});
