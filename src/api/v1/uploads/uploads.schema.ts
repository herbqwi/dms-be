import { z } from '@hono/zod-openapi';

import { STORAGE_CONFIG } from '../../../services/storage';

export const uploadCategorySchema = z.enum(['patient-photo', 'organization-logo', 'document']);
export type UploadCategory = z.infer<typeof uploadCategorySchema>;

export const imageSizeSchema = z.enum(['thumbnail', 'small', 'medium', 'large']);
export type ImageSize = z.infer<typeof imageSizeSchema>;

export const uploadImageInputSchema = z.object({
  category: uploadCategorySchema,
  entityId: z.uuid().optional(),
  generateSizes: z.preprocess((val) => {
    if (!val) return undefined;
    if (Array.isArray(val)) return val;
    if (typeof val === 'string' && val.includes(',')) {
      return val.split(',').map((s) => s.trim());
    }
    if (typeof val === 'string') {
      return [val.trim()];
    }
    return undefined;
  }, z.array(imageSizeSchema).optional()),
});

export type UploadImageInput = z.infer<typeof uploadImageInputSchema>;

export const presignedUploadInputSchema = z
  .object({
    category: z.literal('document'),
    fileName: z.string().min(1).max(100),
    contentType: z.string().min(1).max(255),
    entityId: z.uuid().optional(),
  })
  .or(
    z.object({
      category: z.literal('patient-photo'),
      fileName: z.string().min(1).max(100),
      contentType: z.enum(STORAGE_CONFIG.ALLOWED_IMAGE_TYPES),
      entityId: z.uuid().optional(),
    })
  )
  .or(
    z.object({
      category: z.literal('organization-logo'),
      fileName: z.string().min(1).max(100),
      contentType: z.enum(STORAGE_CONFIG.ALLOWED_IMAGE_TYPES),
      entityId: z.uuid().optional(),
    })
  );

export type PresignedUploadInput = z.infer<typeof presignedUploadInputSchema>;

export const deleteFileInputSchema = z.object({
  key: z.string().min(1),
});

export type DeleteFileInput = z.infer<typeof deleteFileInputSchema>;

export const uploadResultSchema = z.object({
  key: z.string(),
  size: z.number().int(),
  contentType: z.string(),
  sizes: z.record(imageSizeSchema, z.string()).optional(),
});

export type UploadResultResponse = z.infer<typeof uploadResultSchema>;

export const presignedUploadResultSchema = z.object({
  uploadUrl: z.string(),
  key: z.string(),
  expiresAt: z.string(),
});

export type PresignedUploadResultResponse = z.infer<typeof presignedUploadResultSchema>;

export const storageConfigSchema = z.object({
  enabled: z.boolean(),
  maxFileSize: z.number().int(),
  maxImageSize: z.number().int(),
  allowedImageTypes: z.array(z.string()),
  imageSizes: z.record(z.string(), z.object({ width: z.number(), height: z.number() })),
});

export type StorageConfigResponse = z.infer<typeof storageConfigSchema>;
