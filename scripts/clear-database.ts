import { sql } from 'drizzle-orm';

import { db } from '../src/db/index.ts';

const tables = [
  'notification',
  'audit_log',
  'payment',
  'payment_distribution',
  'invoice',
  'treatment_procedure',
  'treatment_plan',
  'appointment',
  'patient_attachment',
  'patient',
  'dentist',
  'branch',
  'role_permission',
  'role',
  'pending_account_deletion',
  'two_factor',
  'subscription',
  'member',
  'invitation',
  'organization',
  'session',
  'account',
  'verification',
  'user',
];

async function clearDatabase() {
  console.info('Clearing all data from database...');
  for (const table of tables) {
    try {
      await db.execute(sql.raw(`TRUNCATE TABLE "${table}" CASCADE`));
      console.info(`Cleared: ${table}`);
    } catch (e) {
      console.info(`Skipped: ${table} - ${(e as Error).message}`);
    }
  }
  console.info('Database cleared!');
  process.exit(0);
}

clearDatabase();
