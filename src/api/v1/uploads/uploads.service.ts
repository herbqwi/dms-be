import { BadRequestException, ForbiddenException } from '../../../lib/exceptions';
import {
  deleteFile,
  generateUploadUrl,
  type ImageSize,
  isStorageEnabled,
  STORAGE_CONFIG,
  type UploadResult,
  uploadImage,
} from '../../../services/storage';
import type { PresignedUploadInput, UploadCategory, UploadImageInput } from './uploads.schema';

export class UploadsService {
  getStorageConfig() {
    return {
      enabled: isStorageEnabled(),
      maxFileSize: STORAGE_CONFIG.MAX_FILE_SIZE,
      maxImageSize: STORAGE_CONFIG.MAX_IMAGE_SIZE,
      allowedImageTypes: [...STORAGE_CONFIG.ALLOWED_IMAGE_TYPES],
      imageSizes: STORAGE_CONFIG.IMAGE_SIZES,
    };
  }

  private getCategoryFolder(category: UploadCategory): string {
    const folders: Record<UploadCategory, string> = {
      'patient-photo': 'patients',
      'organization-logo': 'logos',
      document: 'documents',
    };
    return folders[category];
  }

  private validateOrganizationAccess(key: string, organizationId: string): void {
    const expectedPrefix = `orgs/${organizationId}/`;
    if (!key.startsWith(expectedPrefix)) {
      throw new ForbiddenException('You do not have permission to access this file');
    }
  }

  async uploadImage(
    organizationId: string,
    file: File,
    input: UploadImageInput
  ): Promise<UploadResult> {
    if (!isStorageEnabled()) {
      throw new BadRequestException('File storage is not configured');
    }

    if (
      !STORAGE_CONFIG.ALLOWED_IMAGE_TYPES.includes(
        file.type as (typeof STORAGE_CONFIG.ALLOWED_IMAGE_TYPES)[number]
      )
    ) {
      throw new BadRequestException(
        `Invalid file type. Allowed types: ${STORAGE_CONFIG.ALLOWED_IMAGE_TYPES.join(', ')}`
      );
    }

    if (file.size > STORAGE_CONFIG.MAX_IMAGE_SIZE) {
      throw new BadRequestException(
        `File too large. Maximum size: ${STORAGE_CONFIG.MAX_IMAGE_SIZE / 1024 / 1024}MB`
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const folder = this.getCategoryFolder(input.category);

    const result = await uploadImage(buffer, {
      folder,
      fileName: input.entityId,
      contentType: file.type,
      organizationId,
      generateSizes: input.generateSizes as ImageSize[] | undefined,
      metadata: {
        category: input.category,
        originalName: file.name,
        ...(input.entityId && { entityId: input.entityId }),
      },
    });

    return result;
  }

  async getPresignedUploadUrl(organizationId: string, input: PresignedUploadInput) {
    if (!isStorageEnabled()) {
      throw new BadRequestException('File storage is not configured');
    }

    const folder = this.getCategoryFolder(input.category);
    const extension = input.fileName.split('.').pop() || 'bin';

    const result = await generateUploadUrl({
      folder,
      fileName: input.entityId || input.fileName.replace(/\.[^/.]+$/, ''),
      contentType: input.contentType,
      fileExtension: extension,
      organizationId,
      metadata: {
        category: input.category,
        originalName: input.fileName,
        ...(input.entityId && { entityId: input.entityId }),
      },
    });

    return {
      uploadUrl: result.uploadUrl,
      key: result.key,
      expiresAt: result.expiresAt.toISOString(),
    };
  }

  async deleteFile(organizationId: string, key: string): Promise<void> {
    if (!isStorageEnabled()) {
      throw new BadRequestException('File storage is not configured');
    }

    this.validateOrganizationAccess(key, organizationId);

    await deleteFile(key);
  }
}
