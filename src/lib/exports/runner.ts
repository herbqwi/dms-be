import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { Database } from '../../db';
import { processNextExportJob } from './worker';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const EXPORTS_POLL_INTERVAL_MS = 5000;
const EXPORT_ROOT = path.resolve(env.EXPORTS_DIR);

class ExportJobRunner {
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private processing = false;

  constructor(private db: Database) {}

  async start(): Promise<void> {
    await mkdir(EXPORT_ROOT, { recursive: true });

    if (this.pollTimer) {
      return;
    }

    this.pollTimer = setInterval(() => {
      this.tick().catch((error) => {
        logger.error('[Exports] Poll tick failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }, EXPORTS_POLL_INTERVAL_MS);

    void this.tick().catch((error) => {
      logger.error('[Exports] Initial poll tick failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    });

    logger.info(`[Exports] Export job runner started (every ${EXPORTS_POLL_INTERVAL_MS}ms)`);
  }

  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
      logger.info('[Exports] Export job runner stopped');
    }
  }

  async triggerNow(): Promise<void> {
    await this.tick();
  }

  private async tick(): Promise<void> {
    if (this.processing) {
      return;
    }

    this.processing = true;
    try {
      while (await processNextExportJob(this.db)) {
        // Keep processing until queue is drained.
      }
    } finally {
      this.processing = false;
    }
  }
}

let exportJobRunner: ExportJobRunner | null = null;

export const startExportJobRunner = async (db: Database): Promise<void> => {
  if (exportJobRunner) {
    return;
  }
  exportJobRunner = new ExportJobRunner(db);
  await exportJobRunner.start();
};

export const stopExportJobRunner = (): void => {
  if (!exportJobRunner) {
    return;
  }
  exportJobRunner.stop();
  exportJobRunner = null;
};

export const triggerExportJobRunner = async (): Promise<void> => {
  if (!exportJobRunner) {
    return;
  }
  await exportJobRunner.triggerNow();
};
