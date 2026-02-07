import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

import { DATABASE } from '../config/constants';
import { env } from '../config/env';
import { logger } from '../config/logger';
import * as schema from './schema/index';

const isValidUrl = (value: string) => {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
};

const normalizeDatabaseUrl = (input: string) => {
  const trimmed = input.trim();
  if (isValidUrl(trimmed)) return trimmed;

  const match = trimmed.match(/^(postgres(?:ql)?):\/\/(.+)@([^/]+)(\/.*)?$/);
  if (match) {
    const protocol = match[1]!;
    const userInfo = match[2]!;
    const host = match[3]!;
    const path = match[4] || '';
    const colonIndex = userInfo.indexOf(':');
    const username = colonIndex === -1 ? userInfo : userInfo.slice(0, colonIndex);
    const password = colonIndex === -1 ? '' : userInfo.slice(colonIndex + 1);
    const encodedUserInfo =
      password.length === 0
        ? encodeURIComponent(username)
        : `${encodeURIComponent(username)}:${encodeURIComponent(password)}`;
    const candidate = `${protocol}://${encodedUserInfo}@${host}${path}`;
    if (isValidUrl(candidate)) return candidate;
  }

  const withProtocol = `postgresql://${trimmed}`;
  if (isValidUrl(withProtocol)) return withProtocol;
  throw new Error('Invalid DATABASE_URL');
};

const client = postgres(normalizeDatabaseUrl(env.DATABASE_URL), {
  max: DATABASE.MAX_CONNECTIONS,
  idle_timeout: DATABASE.IDLE_TIMEOUT,
  connect_timeout: DATABASE.CONNECT_TIMEOUT,
  onnotice: () => {},
});

export const db = drizzle(client, { schema });

export type Database = typeof db;

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  latency?: number;
  poolConfig?: {
    maxConnections: number;
    idleTimeout: number;
    connectTimeout: number;
  };
  error?: string;
}> {
  try {
    const start = Date.now();
    await db.execute(sql`SELECT 1`);
    const latency = Date.now() - start;

    return {
      connected: true,
      latency,
      poolConfig: {
        maxConnections: DATABASE.MAX_CONNECTIONS,
        idleTimeout: DATABASE.IDLE_TIMEOUT,
        connectTimeout: DATABASE.CONNECT_TIMEOUT,
      },
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown database error';
    logger.error('Database health check failed:', errorMessage);

    return { connected: false, error: errorMessage };
  }
}

logger.info('Database pool configured', {
  maxConnections: DATABASE.MAX_CONNECTIONS,
  idleTimeout: DATABASE.IDLE_TIMEOUT,
  connectTimeout: DATABASE.CONNECT_TIMEOUT,
});

export async function bootstrapDatabase(): Promise<void> {
  try {
    await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`);
  } catch (error) {
    logger.warn('Could not ensure pgcrypto extension', error);
  }

  try {
    await migrate(db, { migrationsFolder: './src/db/migrations' });
  } catch (error) {
    logger.error('Migration failed:', error);
    process.exit(1);
  }

  const health = await checkDatabaseHealth();
  if (!health.connected) {
    logger.error('Cannot start server: Database connection failed');
    logger.error(`Error: ${health.error}`);
    process.exit(1);
  }
  logger.info(`Database connected (latency: ${health.latency}ms)`);
}

export async function closeDatabaseConnection(): Promise<void> {
  try {
    await client.end();
    logger.info('Database connection closed');
  } catch (error) {
    logger.error('Error closing database connection:', error);
  }
}
