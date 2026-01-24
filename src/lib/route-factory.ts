import { OpenAPIHono } from '@hono/zod-openapi';

import type { AppVariables } from '../types/hono';
import { validationHook } from './openapi-hook';

export const createOpenAPIRouter = () => {
  return new OpenAPIHono<{ Variables: AppVariables }>({
    defaultHook: validationHook,
  });
};
