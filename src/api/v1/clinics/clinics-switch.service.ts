import { eq } from 'drizzle-orm';

import { logger } from '../../../config/logger';
import type { Database } from '../../../db';
import { session as sessionTable } from '../../../db/schema/auth.schema';
import { BadRequestException, NotFoundException } from '../../../lib/exceptions';
import type { ClinicsService } from './clinics.service';

export class ClinicSwitchService {
  constructor(
    private db: Database,
    private clinicsService: ClinicsService
  ) {}

  async switchClinic(sessionId: string, userId: string, clinicId: string) {
    const db = this.db;
    const clinicsService = this.clinicsService;

    try {
      return await db.transaction(async (tx) => {
        const clinic = await clinicsService.getClinic(userId, clinicId);

        if (!clinic) {
          throw new NotFoundException('Clinic not found or access denied');
        }

        const result = await tx
          .update(sessionTable)
          .set({ activeClinicId: clinicId })
          .where(eq(sessionTable.id, sessionId))
          .returning();

        if (result.length === 0) {
          throw new BadRequestException('Failed to update session');
        }

        logger.info(`User ${userId} switched to clinic ${clinicId}`);
        return clinic;
      });
    } catch (error) {
      logger.error('Failed to switch clinic:', error);
      throw error;
    }
  }

  async getActiveClinic(sessionId: string, userId: string) {
    const db = this.db;
    const clinicsService = this.clinicsService;

    const [session] = await db
      .select()
      .from(sessionTable)
      .where(eq(sessionTable.id, sessionId))
      .limit(1);

    if (!session?.activeClinicId) {
      throw new NotFoundException('No active clinic set');
    }

    const clinic = await clinicsService.getClinic(userId, session.activeClinicId);

    if (!clinic) {
      throw new NotFoundException('Active clinic not found or access denied');
    }

    return clinic;
  }

  async clearActiveClinic(sessionId: string) {
    const db = this.db;

    await db
      .update(sessionTable)
      .set({ activeClinicId: null })
      .where(eq(sessionTable.id, sessionId));
  }
}
