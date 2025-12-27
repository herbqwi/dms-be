export type PermissionSet = Set<string>;

export type PermissionCache = Map<string, PermissionSet>;

export interface UserPermissionContext {
  userId: string;
  organizationId: string;
  roleName: string;
  permissions: PermissionSet;
  isOwner: boolean;
}

export interface PermissionCheckResult {
  allowed: boolean;
  missing: string[];
}
