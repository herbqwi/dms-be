import type { auth } from '../config/auth';
import type { PermissionCache, PermissionSet } from '../lib/rbac';
import type { SubscriptionInfo } from '../lib/subscription-limits';

export type SubscriptionCache = Map<string, SubscriptionInfo>;

export type AppVariables = {
  user: typeof auth.$Infer.Session.user | null;
  session: typeof auth.$Infer.Session.session | null;
  activeOrganizationId: string | null;
  subscriptionCache: SubscriptionCache;
  permissionCache: PermissionCache;
  permissions: PermissionSet;
  userRole: string;
  isOwner: boolean;
  dentistId: string | null;
};
