export type PermissionSet = Set<string>;

export type PermissionCache = Map<string, PermissionSet>;

export interface UserPermissionContext {
  userId: string;
  organizationId: string;
  roleName: string;
  permissions: PermissionSet;
  isOwner: boolean;
  dentistId: string | null;
}

export interface PermissionCheckResult {
  allowed: boolean;
  missing: string[];
}
