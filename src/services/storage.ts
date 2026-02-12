import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import sharp from 'sharp';

import { env } from '../config/env';
import { logger } from '../config/logger';

export const STORAGE_CONFIG = {
  ALLOWED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const,
  MAX_FILE_SIZE: 10 * 1024 * 1024,
  MAX_IMAGE_SIZE: 5 * 1024 * 1024,
  IMAGE_SIZES: {
    thumbnail: { width: 150, height: 150 },
    small: { width: 300, height: 300 },
    medium: { width: 600, height: 600 },
    large: { width: 1200, height: 1200 },
  } as const,
  IMAGE_QUALITY: 85,
  PRESIGNED_URL_EXPIRY: 3600,
  UPLOAD_URL_EXPIRY: 300,
} as const;

export type ImageSize = keyof typeof STORAGE_CONFIG.IMAGE_SIZES;
export type AllowedImageType = (typeof STORAGE_CONFIG.ALLOWED_IMAGE_TYPES)[number];

const createS3Client = (): S3Client | null => {
  const { AWS_S3_REGION, AWS_S3_ACCESS_KEY_ID, AWS_S3_SECRET_ACCESS_KEY, AWS_S3_ENDPOINT } = env;

  if (!AWS_S3_REGION || !AWS_S3_ACCESS_KEY_ID || !AWS_S3_SECRET_ACCESS_KEY) {
    logger.warn('S3 storage not configured - file uploads will be disabled');
    return null;
  }

  const config: ConstructorParameters<typeof S3Client>[0] = {
    region: AWS_S3_REGION,
    credentials: {
      accessKeyId: AWS_S3_ACCESS_KEY_ID,
      secretAccessKey: AWS_S3_SECRET_ACCESS_KEY,
    },
  };

  if (AWS_S3_ENDPOINT) {
    config.endpoint = AWS_S3_ENDPOINT;
    config.forcePathStyle = true;
  }

  return new S3Client(config);
};

export const s3Client = createS3Client();

export const isStorageEnabled = (): boolean => {
  return s3Client !== null && !!env.AWS_S3_BUCKET;
};

export interface UploadOptions {
  folder: string;
  fileName?: string;
  contentType: string;
  isPublic?: boolean;
  organizationId?: string;
  metadata?: Record<string, string>;
}

export interface ImageUploadOptions extends UploadOptions {
  resize?: ImageSize;
  generateSizes?: ImageSize[];
  outputFormat?: 'webp' | 'jpeg' | 'png';
}

export interface UploadResult {
  key: string;
  size: number;
  contentType: string;
  sizes?: Record<ImageSize, string>;
}

export interface PresignedUploadUrl {
  uploadUrl: string;
  key: string;
  expiresAt: Date;
}

export const validateImageType = (contentType: string): contentType is AllowedImageType => {
  return STORAGE_CONFIG.ALLOWED_IMAGE_TYPES.includes(contentType as AllowedImageType);
};

export const validateFileSize = (size: number, maxSize?: number): boolean => {
  return size <= (maxSize ?? STORAGE_CONFIG.MAX_FILE_SIZE);
};

export const sanitizeFileName = (fileName: string): string => {
  return fileName
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .substring(0, 100);
};

const generateUniqueFileName = (originalName: string, extension: string): string => {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  const sanitized = sanitizeFileName(originalName.replace(/\.[^/.]+$/, ''));
  return `${sanitized}-${timestamp}-${random}.${extension}`;
};

export const processImage = async (
  buffer: Buffer,
  options: {
    size?: ImageSize;
    format?: 'webp' | 'jpeg' | 'png';
    quality?: number;
  } = {}
): Promise<Buffer> => {
  const { size, format = 'webp', quality = STORAGE_CONFIG.IMAGE_QUALITY } = options;

  let pipeline = sharp(buffer).rotate();

  if (size) {
    const dimensions = STORAGE_CONFIG.IMAGE_SIZES[size];
    pipeline = pipeline.resize(dimensions.width, dimensions.height, {
      fit: 'cover',
      withoutEnlargement: true,
    });
  }

  switch (format) {
    case 'webp':
      pipeline = pipeline.webp({ quality });
      break;
    case 'jpeg':
      pipeline = pipeline.jpeg({ quality, mozjpeg: true });
      break;
    case 'png':
      pipeline = pipeline.png({ compressionLevel: 9 });
      break;
  }

  return pipeline.toBuffer();
};

export const getImageMetadata = async (
  buffer: Buffer
): Promise<{
  width: number;
  height: number;
  format: string;
}> => {
  const metadata = await sharp(buffer).metadata();
  return {
    width: metadata.width ?? 0,
    height: metadata.height ?? 0,
    format: metadata.format ?? 'unknown',
  };
};

const getBucket = (): string => {
  if (!env.AWS_S3_BUCKET) {
    throw new Error('AWS_S3_BUCKET is not configured');
  }
  return env.AWS_S3_BUCKET;
};

const buildKey = (options: UploadOptions, fileName: string): string => {
  const parts: string[] = [];

  if (options.organizationId) {
    parts.push(`orgs/${options.organizationId}`);
  }

  parts.push(options.folder);
  parts.push(fileName);

  return parts.join('/');
};

export const getFileUrl = (key: string): string => {
  if (!key) return '';

  if (env.AWS_CLOUDFRONT_URL) {
    return `${env.AWS_CLOUDFRONT_URL}/${key}`;
  }

  const bucket = env.AWS_S3_BUCKET;
  const region = env.AWS_S3_REGION;

  if (env.AWS_S3_ENDPOINT) {
    return `${env.AWS_S3_ENDPOINT}/${bucket}/${key}`;
  }

  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
};

export const uploadFile = async (buffer: Buffer, options: UploadOptions): Promise<UploadResult> => {
  if (!s3Client) {
    throw new Error('S3 storage is not configured');
  }

  const bucket = getBucket();
  const extension = options.contentType.split('/')[1] || 'bin';
  const fileName = options.fileName
    ? `${sanitizeFileName(options.fileName)}.${extension}`
    : generateUniqueFileName('file', extension);
  const key = buildKey(options, fileName);

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: buffer,
    ContentType: options.contentType,
    CacheControl: 'max-age=31536000',
    Metadata: options.metadata,
  });

  await s3Client.send(command);

  logger.info('File uploaded to S3', { key, size: buffer.length });

  return {
    key,
    size: buffer.length,
    contentType: options.contentType,
  };
};

export const uploadImage = async (
  buffer: Buffer,
  options: ImageUploadOptions
): Promise<UploadResult> => {
  if (!s3Client) {
    throw new Error('S3 storage is not configured');
  }

  if (!validateImageType(options.contentType)) {
    throw new Error(`Invalid image type: ${options.contentType}`);
  }

  if (!validateFileSize(buffer.length, STORAGE_CONFIG.MAX_IMAGE_SIZE)) {
    throw new Error(
      `Image exceeds maximum size of ${STORAGE_CONFIG.MAX_IMAGE_SIZE / 1024 / 1024}MB`
    );
  }

  const bucket = getBucket();
  const outputFormat = options.outputFormat ?? 'webp';
  const extension = outputFormat;

  const processedBuffer = await processImage(buffer, {
    size: options.resize,
    format: outputFormat,
  });

  const fileName = options.fileName
    ? `${sanitizeFileName(options.fileName)}.${extension}`
    : generateUniqueFileName('image', extension);
  const key = buildKey(options, fileName);

  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: processedBuffer,
      ContentType: `image/${outputFormat}`,
      CacheControl: 'max-age=31536000',
      Metadata: options.metadata,
    })
  );

  const result: UploadResult = {
    key,
    size: processedBuffer.length,
    contentType: `image/${outputFormat}`,
  };

  if (options.generateSizes && options.generateSizes.length > 0) {
    result.sizes = {} as Record<ImageSize, string>;

    for (const size of options.generateSizes) {
      const sizedBuffer = await processImage(buffer, {
        size,
        format: outputFormat,
      });

      const sizeFileName = fileName.replace(`.${extension}`, `-${size}.${extension}`);
      const sizeKey = buildKey(options, sizeFileName);

      await s3Client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: sizeKey,
          Body: sizedBuffer,
          ContentType: `image/${outputFormat}`,
          CacheControl: 'max-age=31536000',
          Metadata: options.metadata,
        })
      );

      result.sizes[size] = sizeKey;
    }
  }

  logger.info('Image uploaded to S3', {
    key,
    originalSize: buffer.length,
    processedSize: processedBuffer.length,
    sizes: options.generateSizes,
  });

  return result;
};

export const uploadLargeFile = async (
  data: Buffer | Uint8Array,
  size: number,
  options: UploadOptions
): Promise<UploadResult> => {
  if (!s3Client) {
    throw new Error('S3 storage is not configured');
  }

  const bucket = getBucket();
  const extension = options.contentType.split('/')[1] || 'bin';
  const fileName = options.fileName
    ? `${sanitizeFileName(options.fileName)}.${extension}`
    : generateUniqueFileName('file', extension);
  const key = buildKey(options, fileName);

  const upload = new Upload({
    client: s3Client,
    params: {
      Bucket: bucket,
      Key: key,
      Body: Buffer.from(data),
      ContentType: options.contentType,
      CacheControl: 'max-age=31536000',
      Metadata: options.metadata,
    },
    queueSize: 4,
    partSize: 5 * 1024 * 1024,
  });

  await upload.done();

  logger.info('Large file uploaded to S3', { key, size });

  return {
    key,
    size,
    contentType: options.contentType,
  };
};

export const generateUploadUrl = async (
  options: UploadOptions & { fileExtension: string }
): Promise<PresignedUploadUrl> => {
  if (!s3Client) {
    throw new Error('S3 storage is not configured');
  }

  const bucket = getBucket();
  const fileName = options.fileName
    ? `${sanitizeFileName(options.fileName)}.${options.fileExtension}`
    : generateUniqueFileName('upload', options.fileExtension);
  const key = buildKey(options, fileName);

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: options.contentType,
    CacheControl: 'max-age=31536000',
    Metadata: options.metadata,
  });

  const uploadUrl = await getSignedUrl(s3Client, command, {
    expiresIn: STORAGE_CONFIG.UPLOAD_URL_EXPIRY,
  });

  const expiresAt = new Date(Date.now() + STORAGE_CONFIG.UPLOAD_URL_EXPIRY * 1000);

  return {
    uploadUrl,
    key,
    expiresAt,
  };
};

export const generateDownloadUrl = async (key: string, expiresIn?: number): Promise<string> => {
  if (!s3Client) {
    throw new Error('S3 storage is not configured');
  }

  const command = new GetObjectCommand({
    Bucket: getBucket(),
    Key: key,
  });

  return getSignedUrl(s3Client, command, {
    expiresIn: expiresIn ?? STORAGE_CONFIG.PRESIGNED_URL_EXPIRY,
  });
};

export const deleteFile = async (key: string): Promise<void> => {
  if (!s3Client) {
    throw new Error('S3 storage is not configured');
  }

  const command = new DeleteObjectCommand({
    Bucket: getBucket(),
    Key: key,
  });

  await s3Client.send(command);

  logger.info('File deleted from S3', { key });
};

export const fileExists = async (key: string): Promise<boolean> => {
  if (!s3Client) {
    return false;
  }

  try {
    const command = new HeadObjectCommand({
      Bucket: getBucket(),
      Key: key,
    });

    await s3Client.send(command);
    return true;
  } catch {
    return false;
  }
};

export interface DownloadAndUploadOptions {
  folder: string;
  fileName?: string;
  resize?: ImageSize;
  outputFormat?: 'webp' | 'jpeg' | 'png';
}

export const downloadAndUploadImage = async (
  imageUrl: string,
  options: DownloadAndUploadOptions
): Promise<string | null> => {
  if (!s3Client || !isStorageEnabled()) {
    logger.warn('S3 storage not configured, skipping image download');
    return null;
  }

  try {
    const response = await fetch(imageUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Naab/1.0)',
      },
    });

    if (!response.ok) {
      logger.warn('Failed to download image from URL', {
        url: imageUrl,
        status: response.status,
      });
      return null;
    }

    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length === 0) {
      logger.warn('Downloaded image is empty', { url: imageUrl });
      return null;
    }

    if (buffer.length > STORAGE_CONFIG.MAX_IMAGE_SIZE) {
      logger.warn('Downloaded image exceeds size limit', {
        url: imageUrl,
        size: buffer.length,
        maxSize: STORAGE_CONFIG.MAX_IMAGE_SIZE,
      });
      return null;
    }

    const outputFormat = options.outputFormat ?? 'webp';
    const processedBuffer = await processImage(buffer, {
      size: options.resize ?? 'medium',
      format: outputFormat,
    });

    const bucket = getBucket();
    const fileName = options.fileName
      ? `${sanitizeFileName(options.fileName)}.${outputFormat}`
      : generateUniqueFileName('avatar', outputFormat);
    const key = `${options.folder}/${fileName}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: processedBuffer,
        ContentType: `image/${outputFormat}`,
        CacheControl: 'max-age=31536000',
      })
    );

    logger.info('Downloaded and uploaded image to S3', {
      sourceUrl: imageUrl,
      key,
      originalSize: buffer.length,
      processedSize: processedBuffer.length,
    });

    return getFileUrl(key);
  } catch (error) {
    logger.error('Failed to download and upload image', {
      url: imageUrl,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return null;
  }
};
