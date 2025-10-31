/* eslint-disable @typescript-eslint/no-explicit-any */
import type { OpenAPIHono } from '@hono/zod-openapi';

import type { Database } from '../../db';

export interface FeatureModule {
  name: string;
  path: string;
  routes: (db: Database) => OpenAPIHono<any, any, any>;
  requiresAuth?: boolean;
  version?: string;
}

export interface PublicFeatureModule {
  name: string;
  path: string;
  routes: () => OpenAPIHono<any, any, any>;
}
