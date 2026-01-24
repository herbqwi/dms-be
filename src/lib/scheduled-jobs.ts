import { InvoicesService } from '../api/v1/invoices/invoices.service';
import { logger } from '../config/logger';
import type { Database } from '../db';

export interface ScheduledJob {
  name: string;
  intervalMs: number;
  execute: () => Promise<void>;
}

export class ScheduledJobRunner {
  private jobs: Map<string, ReturnType<typeof setInterval>> = new Map();
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  start(): void {
    this.registerJob({
      name: 'mark-overdue-invoices',
      intervalMs: 60 * 60 * 1000,
      execute: async () => {
        const invoicesService = new InvoicesService(this.db);
        const result = await invoicesService.markOverdueInvoices();
        if (result.updated > 0) {
          logger.info(`[Scheduled] Marked ${result.updated} invoices as overdue`);
        }
      },
    });

    logger.info('[Scheduled] All scheduled jobs started');
  }

  private registerJob(job: ScheduledJob): void {
    job.execute().catch((error) => {
      logger.error(`[Scheduled] Initial run of ${job.name} failed`, {
        error: error instanceof Error ? error.message : String(error),
      });
    });

    const intervalId = setInterval(() => {
      job.execute().catch((error) => {
        logger.error(`[Scheduled] Job ${job.name} failed`, {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }, job.intervalMs);

    this.jobs.set(job.name, intervalId);
    logger.info(`[Scheduled] Registered job: ${job.name} (runs every ${job.intervalMs / 1000}s)`);
  }

  stop(): void {
    for (const [name, intervalId] of this.jobs) {
      clearInterval(intervalId);
      logger.info(`[Scheduled] Stopped job: ${name}`);
    }
    this.jobs.clear();
  }
}

let scheduledJobRunner: ScheduledJobRunner | null = null;

export const startScheduledJobs = (db: Database): void => {
  if (scheduledJobRunner) {
    return;
  }
  scheduledJobRunner = new ScheduledJobRunner(db);
  scheduledJobRunner.start();
};

export const stopScheduledJobs = (): void => {
  if (scheduledJobRunner) {
    scheduledJobRunner.stop();
    scheduledJobRunner = null;
  }
};
