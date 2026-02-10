import { sql } from 'drizzle-orm';

import { db } from '../src/db';

async function nukeDatabase() {
  console.log('Nuking database...');
  await db.execute(sql`DROP SCHEMA public CASCADE`);
  await db.execute(sql`CREATE SCHEMA public`);
  console.log('Database nuked successfully.');
  process.exit(0);
}

nukeDatabase().catch((error) => {
  console.error('Failed to nuke database:', error);
  process.exit(1);
});
