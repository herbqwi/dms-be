import { appointmentsRoutes } from './appointments';
import { branchesRoutes } from './branches';
import { dentistsRoutes } from './dentists';
import { healthRoutes } from './health';
import { invoicesRoutes } from './invoices';
import { patientsRoutes } from './patients';
import { treatmentPlansRoutes } from './treatment-plans';
import type { FeatureModule, PublicFeatureModule } from './types';

export const protectedFeatures: FeatureModule[] = [
  {
    name: 'branches',
    path: '/branches',
    routes: branchesRoutes,
    requiresAuth: true,
  },
  {
    name: 'patients',
    path: '/patients',
    routes: patientsRoutes,
    requiresAuth: true,
  },
  {
    name: 'dentists',
    path: '/dentists',
    routes: dentistsRoutes,
    requiresAuth: true,
  },
  {
    name: 'appointments',
    path: '/appointments',
    routes: appointmentsRoutes,
    requiresAuth: true,
  },
  {
    name: 'treatment-plans',
    path: '/treatment-plans',
    routes: treatmentPlansRoutes,
    requiresAuth: true,
  },
  {
    name: 'invoices',
    path: '/invoices',
    routes: invoicesRoutes,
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
