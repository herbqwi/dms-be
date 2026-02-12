import { logger } from '../../config/logger';
import type { Database } from '../../db';
import { processNextConversionJob } from './worker';

const CONVERSION_POLL_INTERVAL_MS = 5000;

class CurrencyConversionRunner {
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private processing = false;

  constructor(private db: Database) {}

  start(): void {
    if (this.pollTimer) {
      return;
    }

    this.pollTimer = setInterval(() => {
      this.tick().catch((error) => {
        logger.error('[CurrencyConversion] Poll tick failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }, CONVERSION_POLL_INTERVAL_MS);

    void this.tick();

    logger.info(`[CurrencyConversion] Runner started (every ${CONVERSION_POLL_INTERVAL_MS}ms)`);
  }

  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
      logger.info('[CurrencyConversion] Runner stopped');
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
      while (await processNextConversionJob(this.db)) {
        void 0;
      }
    } finally {
      this.processing = false;
    }
  }
}

let conversionRunner: CurrencyConversionRunner | null = null;

export const startConversionRunner = (db: Database): void => {
  if (conversionRunner) {
    return;
  }
  conversionRunner = new CurrencyConversionRunner(db);
  conversionRunner.start();
};

export const stopConversionRunner = (): void => {
  if (!conversionRunner) {
    return;
  }
  conversionRunner.stop();
  conversionRunner = null;
};

export const triggerConversionRunner = async (): Promise<void> => {
  if (!conversionRunner) {
    return;
  }
  await conversionRunner.triggerNow();
};
