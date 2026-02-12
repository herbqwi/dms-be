import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { bootstrapDatabase, closeDatabaseConnection, db } from './db';
import { startConversionRunner, stopConversionRunner } from './lib/currency-conversion';
import { startExportJobRunner, stopExportJobRunner } from './lib/exports/runner';
import { startScheduledJobs, stopScheduledJobs } from './lib/scheduled-jobs';

// --- Bootstrap database ---
logger.info(`Environment: ${env.NODE_ENV}`);
logger.info(`Log Level: ${env.LOG_LEVEL}`);

await bootstrapDatabase();

// --- Create app ---
const app = createApp();

// --- Start server ---
const port = parseInt(env.PORT, 10);
const host = env.HOST;

const server = Bun.serve({
  port,
  hostname: host,
  fetch: app.fetch,
});

(globalThis as unknown as { __bunServer: typeof server }).__bunServer = server;

logger.info(`Server running at http://${host}:${port}`);

startScheduledJobs(db);
await startExportJobRunner(db);
startConversionRunner(db);

// --- Graceful shutdown ---
const SHUTDOWN_TIMEOUT = 30000;

const shutdown = async (signal: string) => {
  logger.info(`${signal} received, starting graceful shutdown...`);

  const timeoutId = setTimeout(() => {
    logger.error('Graceful shutdown timeout exceeded, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT);

  try {
    server.stop();
    logger.info('Server stopped accepting new connections');

    stopScheduledJobs();
    stopExportJobRunner();
    stopConversionRunner();

    await closeDatabaseConnection();

    clearTimeout(timeoutId);
    logger.info('Graceful shutdown complete');
    process.exit(0);
  } catch (error) {
    clearTimeout(timeoutId);
    logger.error('Error during shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
