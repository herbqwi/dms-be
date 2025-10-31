import { branchesRoutes } from './branches';
import { clinicsRoutes } from './clinics';
import { healthRoutes } from './health';
import type { FeatureModule, PublicFeatureModule } from './types';

export const protectedFeatures: FeatureModule[] = [
  {
    name: 'clinics',
    path: '/clinics',
    routes: clinicsRoutes,
    requiresAuth: true,
  },
  {
    name: 'branches',
    path: '/branches',
    routes: branchesRoutes,
    requiresAuth: true,
  },
];

export const publicFeatures: PublicFeatureModule[] = [
  {
    name: 'health',
    path: '/health',
    routes: healthRoutes,
  },
];
