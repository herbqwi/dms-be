import { z } from '@hono/zod-openapi';

export const errorResponseSchema = z.object({
  success: z.literal(false),
  error: z.object({
    message: z.string(),
    code: z.string(),
    status: z.number(),
    details: z.unknown().optional(),
    stack: z.string().optional(),
  }),
  timestamp: z.string(),
  path: z.string(),
});

export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export const badRequestErrorSchema = errorResponseSchema;
export const unauthorizedErrorSchema = errorResponseSchema;
export const forbiddenErrorSchema = errorResponseSchema;
export const notFoundErrorSchema = errorResponseSchema;
export const conflictErrorSchema = errorResponseSchema;
export const unprocessableEntityErrorSchema = errorResponseSchema;
export const internalServerErrorSchema = errorResponseSchema;

const createErrorResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema: errorResponseSchema,
    },
  },
});

export const commonErrorResponses = {
  400: createErrorResponse('Bad request'),
  401: createErrorResponse('Unauthorized'),
  403: createErrorResponse('Forbidden'),
  404: createErrorResponse('Not found'),
  409: createErrorResponse('Conflict'),
  422: createErrorResponse('Unprocessable entity'),
  500: createErrorResponse('Internal server error'),
} as const;

export const authErrorResponses = {
  401: commonErrorResponses[401],
  403: commonErrorResponses[403],
} as const;

export const crudErrorResponses = {
  ...authErrorResponses,
  400: commonErrorResponses[400],
  404: commonErrorResponses[404],
  409: commonErrorResponses[409],
} as const;
