import { eq } from 'drizzle-orm';

import type { Database } from '../../../db';
import { userPreferences } from '../../../db/schema';
import { BadRequestException } from '../../../lib/exceptions';
import type {
  UpdateUserPreferencesInput,
  UserPreferencesResponse,
} from './user-preferences.schema';

export class UserPreferencesService {
  constructor(private db: Database) {}

  async getUserPreferences(userId: string | null): Promise<UserPreferencesResponse> {
    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    const existing = await this.db.query.userPreferences.findFirst({
      where: eq(userPreferences.userId, userId),
    });

    if (existing) {
      return existing as UserPreferencesResponse;
    }

    const [created] = await this.db
      .insert(userPreferences)
      .values({
        id: crypto.randomUUID(),
        userId,
      })
      .returning();

    if (!created) {
      throw new BadRequestException('Failed to create user preferences');
    }

    return created as UserPreferencesResponse;
  }

  async updateUserPreferences(
    userId: string | null,
    input: UpdateUserPreferencesInput
  ): Promise<UserPreferencesResponse> {
    if (!userId) {
      throw new BadRequestException('User not authenticated');
    }

    const existing = await this.db.query.userPreferences.findFirst({
      where: eq(userPreferences.userId, userId),
    });

    if (!existing) {
      const [created] = await this.db
        .insert(userPreferences)
        .values({
          id: crypto.randomUUID(),
          userId,
          ...input,
        })
        .returning();

      if (!created) {
        throw new BadRequestException('Failed to create user preferences');
      }

      return created as UserPreferencesResponse;
    }

    const [updated] = await this.db
      .update(userPreferences)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(eq(userPreferences.userId, userId))
      .returning();

    if (!updated) {
      throw new BadRequestException('Failed to update user preferences');
    }

    return updated as UserPreferencesResponse;
  }
}
