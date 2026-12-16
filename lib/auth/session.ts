import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/utils/errors";
import { hasAnyPermission, hasPermission, type AuthenticatedProfile } from "@/lib/permissions/rbac";
import type { PermissionCode, RoleSlug } from "@/lib/permissions/matrix";

interface ProfileRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  branch_id: string | null;
  can_access_all_branches: boolean;
  roles: {
    slug: RoleSlug;
    name: string;
    role_permissions: Array<{
      permissions: {
        code: PermissionCode;
      } | null;
    }>;
  } | null;
}

/**
 * Load and verify the currently authenticated employee profile and permissions.
 * Uses supabase.auth.getUser() (server-verified JWT) and reads role grants from PostgreSQL.
 */
export const getCurrentUser = cache(async (): Promise<AuthenticatedProfile | null> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data, error } = await supabase
    .from("profiles")
    .select(
      `
      id,
      full_name,
      email,
      phone,
      is_active,
      branch_id,
      can_access_all_branches,
      roles (
        slug,
        name,
        role_permissions (
          permissions (
            code
          )
        )
      )
    `
    )
    .eq("id", user.id)
    .single<ProfileRow>();

  if (error || !data || !data.roles) {
    return null;
  }

  const permissionSet = new Set<PermissionCode>();
  for (const rp of data.roles.role_permissions ?? []) {
    if (rp.permissions?.code) {
      permissionSet.add(rp.permissions.code);
    }
  }

  return {
    id: data.id,
    fullName: data.full_name,
    email: data.email,
    phone: data.phone,
    roleSlug: data.roles.slug,
    roleName: data.roles.name,
    isActive: data.is_active,
    branchId: data.branch_id,
    canAccessAllBranches: Boolean(data.can_access_all_branches),
    permissions: permissionSet,
  };
});

/** Require an active authenticated profile; throws AppError(401/403) otherwise. */
export async function requireAuth(): Promise<AuthenticatedProfile> {
  const profile = await getCurrentUser();
  if (!profile) {
    throw new AppError("Authentication required", "UNAUTHORIZED", 401);
  }
  if (!profile.isActive) {
    throw new AppError("Your account has been deactivated. Contact an administrator.", "FORBIDDEN", 403);
  }
  return profile;
}

/** Require both authentication and a specific RBAC permission code. */
export async function requirePermission(permission: PermissionCode): Promise<AuthenticatedProfile> {
  const profile = await requireAuth();
  if (!hasPermission(profile, permission)) {
    throw new AppError(`Missing required permission: ${permission}`, "FORBIDDEN", 403);
  }
  return profile;
}

/** Require authentication and at least one permission from a list. */
export async function requireAnyPermission(
  permissions: readonly PermissionCode[]
): Promise<AuthenticatedProfile> {
  const profile = await requireAuth();
  if (!hasAnyPermission(profile, permissions)) {
    throw new AppError(
      `Missing required permission: ${permissions.join(" or ")}`,
      "FORBIDDEN",
      403
    );
  }
  return profile;
}
