import { ROLE_PERMISSION_MATRIX, type PermissionCode, type RoleSlug } from "./matrix";

export interface AuthenticatedProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  roleSlug: RoleSlug;
  roleName: string;
  isActive: boolean;
  branchId?: string | null;
  canAccessAllBranches?: boolean;
  permissions: Set<PermissionCode>;
}

/** Check if a role or loaded user permission set grants the requested permission. */
export function hasPermission(
  subject: Pick<AuthenticatedProfile, "roleSlug" | "permissions" | "isActive"> | RoleSlug,
  permission: PermissionCode
): boolean {
  if (typeof subject === "string") {
    return ROLE_PERMISSION_MATRIX[subject]?.includes(permission) ?? false;
  }

  if (!subject.isActive) return false;
  if (subject.roleSlug === "super_admin") return true;
  return subject.permissions.has(permission);
}

/** Check if any permission from a list is granted. */
export function hasAnyPermission(
  subject: Pick<AuthenticatedProfile, "roleSlug" | "permissions" | "isActive"> | RoleSlug,
  permissions: readonly PermissionCode[]
): boolean {
  return permissions.some((perm) => hasPermission(subject, perm));
}
