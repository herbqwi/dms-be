import { createRoute, z } from '@hono/zod-openapi';

import { commonErrorResponses } from '../../../lib/error-schema';
import {
  deleteFileInputSchema,
  presignedUploadInputSchema,
  presignedUploadResultSchema,
  storageConfigSchema,
  uploadImageInputSchema,
  uploadResultSchema,
} from './uploads.schema';

const tags = ['Uploads'];

export const getStorageConfigRoute = createRoute({
  method: 'get',
  path: '/config',
  tags,
  summary: 'Get storage configuration',
  description: 'Returns the storage configuration including limits and allowed types',
  responses: {
    200: {
      description: 'Storage configuration',
      content: {
        'application/json': {
          schema: storageConfigSchema,
        },
      },
    },
  },
});

export const uploadImageRoute = createRoute({
  method: 'post',
  path: '/image',
  tags,
  summary: 'Upload an image',
  description:
    'Upload an image file. Returns the S3 key to store in the database. Use getFileUrl() to generate the URL when needed.',
  request: {
    query: uploadImageInputSchema,
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({
            file: z.instanceof(File).openapi({
              type: 'string',
              format: 'binary',
            }),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    201: {
      description: 'Image uploaded successfully',
      content: {
        'application/json': {
          schema: uploadResultSchema,
        },
      },
    },
    ...commonErrorResponses,
  },
});

export const getPresignedUploadUrlRoute = createRoute({
  method: 'post',
  path: '/presigned-url',
  tags,
  summary: 'Get presigned upload URL',
  description:
    'Generate a presigned URL for direct client-side uploads to S3. Returns the key to store in the database.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: presignedUploadInputSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Presigned URL generated successfully',
      content: {
        'application/json': {
          schema: presignedUploadResultSchema,
        },
      },
    },
    ...commonErrorResponses,
  },
});

export const deleteFileRoute = createRoute({
  method: 'delete',
  path: '/file',
  tags,
  summary: 'Delete a file',
  description:
    'Delete a file from storage. Only files belonging to the organization can be deleted.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: deleteFileInputSchema,
        },
      },
      required: true,
    },
  },
  responses: {
    204: {
      description: 'File deleted successfully',
    },
    ...commonErrorResponses,
  },
});
