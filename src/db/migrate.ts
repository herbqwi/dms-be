import { migrate } from 'drizzle-orm/postgres-js/migrator';

import { logger } from '../config/logger';
import { db } from './index';

const runMigration = async () => {
  logger.info('Running migrations...');

  try {
    await migrate(db, { migrationsFolder: './src/db/migrations' });
    logger.info('Migrations completed successfully!');
    process.exit(0);
  } catch (error) {
    logger.error('Migration failed:', error);
    process.exit(1);
  }
};

runMigration();
