import { sql } from 'drizzle-orm';

import { db } from '../src/db/index.ts';

const tables = [
  'notification',
  'audit_log',
  'payment_distribution',
  'payment',
  'expense_item',
  'expense',
  'export_job',
  'invoice',
  'tooth_treatment',
  'visit',
  'patient_allergy',
  'patient_attachment',
  'patient',
  'allergy',
  'treatment',
  'dentist',
  'branch_stock',
  'stock_item',
  'branch',
  'user_preference',
  'ownership_transfer_otp',
  'member_permission',
  'role_permission',
  'role',
  'permission',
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
