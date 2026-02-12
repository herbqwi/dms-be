import type { OpenAPIHono } from '@hono/zod-openapi';
import type { Env } from 'hono';

import type { Database } from '../../db';
import type { AppVariables } from '../../types/hono';

type ProtectedRouteHono = OpenAPIHono<{ Variables: AppVariables }>;
type PublicRouteHono = OpenAPIHono<Env>;

export interface FeatureModule {
  name: string;
  path: string;
  routes: (db: Database) => ProtectedRouteHono;
  requiresAuth?: boolean;
  version?: string;
}

export interface PublicFeatureModule {
  name: string;
  path: string;
  routes: () => PublicRouteHono;
}
