import { z } from '@hono/zod-openapi';

import { timestampsSchema } from '../../../lib/schema-helpers';

export const languageSchema = z.enum(['en', 'ar']);

export const fontSizeSchema = z.enum(['small', 'medium', 'large']);

export const themeModeSchema = z.enum(['light', 'dark', 'system']);

export const tableColumnPreferenceSchema = z.object({
  columnId: z.string(),
  visible: z.boolean(),
});

export const tablePreferenceSchema = z.object({
  columnOrder: z.array(tableColumnPreferenceSchema),
});

export const tablePreferencesSchema = z.record(z.string(), tablePreferenceSchema);

export const userPreferencesResponseSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  language: languageSchema,
  fontSize: fontSizeSchema,
  primaryColor: z.string(),
  theme: themeModeSchema,
  starredColors: z.array(z.string()),
  tablePreferences: tablePreferencesSchema,
  ...timestampsSchema,
});

export const updateUserPreferencesSchema = z.object({
  language: languageSchema.optional(),
  fontSize: fontSizeSchema.optional(),
  primaryColor: z.string().optional(),
  theme: themeModeSchema.optional(),
  starredColors: z.array(z.string()).optional(),
  tablePreferences: tablePreferencesSchema.optional(),
});

export type Language = z.infer<typeof languageSchema>;
export type FontSize = z.infer<typeof fontSizeSchema>;
export type ThemeMode = z.infer<typeof themeModeSchema>;
export type TableColumnPreference = z.infer<typeof tableColumnPreferenceSchema>;
export type TablePreference = z.infer<typeof tablePreferenceSchema>;
export type TablePreferences = z.infer<typeof tablePreferencesSchema>;
export type UserPreferencesResponse = z.infer<typeof userPreferencesResponseSchema>;
export type UpdateUserPreferencesInput = z.infer<typeof updateUserPreferencesSchema>;
