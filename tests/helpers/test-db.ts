import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import * as schema from '../../src/db/schema';

export const createTestDb = () => {
  const connectionString = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('TEST_DATABASE_URL or DATABASE_URL must be set for testing');
  }

  const client = postgres(connectionString, { max: 1 });
  const db = drizzle(client, { schema });

  return { db, client };
};

export const cleanDatabase = async (db: ReturnType<typeof createTestDb>['db']) => {
  await db.delete(schema.branch);
  await db.delete(schema.clinicMember);
  await db.delete(schema.clinic);
  await db.delete(schema.session);
  await db.delete(schema.account);
  await db.delete(schema.verification);
  await db.delete(schema.user);
};
