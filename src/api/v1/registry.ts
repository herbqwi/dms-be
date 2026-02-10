import { accountDeletionRoutes } from './account-deletion';
import { allergiesRoutes } from './allergies';
import { branchesRoutes } from './branches';
import { dashboardRoutes } from './dashboard';
import { dentistsRoutes } from './dentists';
import { expensesRoutes } from './expenses';
import { exportsRoutes } from './exports';
import { healthRoutes } from './health';
import { invoicesRoutes } from './invoices';
import { notificationsRoutes } from './notifications';
import { organizationsRoutes } from './organizations';
import { patientAttachmentsRoutes } from './patient-attachments';
import { patientPortalRoutes } from './patient-portal';
import { patientsRoutes } from './patients';
import { rolesRoutes } from './roles';
import { sseRoutes } from './sse';
import { stockRoutes } from './stock';
import { subscriptionRoutes } from './subscription';
import { superAdminRoutes } from './super-admin';
import { treasuryRoutes } from './treasury';
import { treatmentsRoutes } from './treatments';
import type { FeatureModule, PublicFeatureModule } from './types';
import { uploadsRoutes } from './uploads';
import { userPreferencesRoutes } from './user-preferences';
import { visitsRoutes } from './visits';

export const protectedFeatures: FeatureModule[] = [
  {
    name: 'account-deletion',
    path: '/account-deletion',
    routes: accountDeletionRoutes,
    requiresAuth: true,
  },
  {
    name: 'allergies',
    path: '/allergies',
    routes: allergiesRoutes,
    requiresAuth: true,
  },
  {
    name: 'branches',
    path: '/branches',
    routes: branchesRoutes,
    requiresAuth: true,
  },
  {
    name: 'dashboard',
    path: '/dashboard',
    routes: dashboardRoutes,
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
    name: 'visits',
    path: '/visits',
    routes: visitsRoutes,
    requiresAuth: true,
  },
  {
    name: 'treatments',
    path: '/treatments',
    routes: treatmentsRoutes,
    requiresAuth: true,
  },
  {
    name: 'invoices',
    path: '/invoices',
    routes: invoicesRoutes,
    requiresAuth: true,
  },
  {
    name: 'subscription',
    path: '/subscription',
    routes: subscriptionRoutes,
    requiresAuth: true,
  },
  {
    name: 'uploads',
    path: '/uploads',
    routes: uploadsRoutes,
    requiresAuth: true,
  },
  {
    name: 'roles',
    path: '/roles',
    routes: rolesRoutes,
    requiresAuth: true,
  },
  {
    name: 'notifications',
    path: '/notifications',
    routes: notificationsRoutes,
    requiresAuth: true,
  },
  {
    name: 'organizations',
    path: '/organizations',
    routes: organizationsRoutes,
    requiresAuth: true,
  },
  {
    name: 'patient-attachments',
    path: '/patient-attachments',
    routes: patientAttachmentsRoutes,
    requiresAuth: true,
  },
  {
    name: 'treasury',
    path: '/treasury',
    routes: treasuryRoutes,
    requiresAuth: true,
  },
  {
    name: 'user-preferences',
    path: '/user-preferences',
    routes: userPreferencesRoutes,
    requiresAuth: true,
  },
  {
    name: 'stock',
    path: '/stock',
    routes: stockRoutes,
    requiresAuth: true,
  },
  {
    name: 'expenses',
    path: '/expenses',
    routes: expensesRoutes,
    requiresAuth: true,
  },
  {
    name: 'exports',
    path: '/exports',
    routes: exportsRoutes,
    requiresAuth: true,
  },
  {
    name: 'super-admin',
    path: '/super-admin',
    routes: superAdminRoutes,
    requiresAuth: true,
  },
  {
    name: 'patient-portal',
    path: '/patient-portal',
    routes: patientPortalRoutes,
    requiresAuth: true,
  },
  {
    name: 'sse',
    path: '/sse',
    routes: sseRoutes,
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
