"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  inviteUserSchema,
  toggleRolePermissionSchema,
  updateUserSchema,
  type InviteUserInput,
  type ToggleRolePermissionInput,
  type UpdateUserInput,
} from "./schemas";

/**
 * Create a new staff user in Supabase Auth + public.profiles.
 * Requires `users:create` and server-only SUPABASE_SERVICE_ROLE_KEY.
 */
export async function inviteUserAction(
  input: InviteUserInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("users:create");
    const parsed = inviteUserSchema.parse(input);
    const supabase = await createClient();

    const { data: targetRole, error: roleError } = await supabase
      .from("roles")
      .select("id, slug, name")
      .eq("id", parsed.roleId)
      .single();

    if (roleError || !targetRole) {
      throw new AppError("Selected role does not exist", "INVALID_ROLE", 400);
    }

    if (targetRole.slug === "super_admin" && actor.roleSlug !== "super_admin") {
      throw new AppError("Only Super Admins can provision another Super Admin", "FORBIDDEN", 403);
    }

    const adminClient = createAdminClient();
    const { data: createdAuth, error: authError } = await adminClient.auth.admin.createUser({
      email: parsed.email,
      password: parsed.temporaryPassword,
      email_confirm: true,
    });

    if (authError || !createdAuth.user) {
      throw new AppError(authError?.message ?? "Failed to create auth account", "AUTH_CREATE_FAILED", 400);
    }

    const userId = createdAuth.user.id;
    const { error: profileError } = await adminClient.from("profiles").insert({
      id: userId,
      full_name: parsed.fullName,
      email: parsed.email,
      phone: parsed.phone || null,
      role_id: parsed.roleId,
      is_active: true,
      timezone: "Asia/Kolkata",
    });

    if (profileError) {
      // Roll back auth user so orphaned auth accounts are never left behind
      await adminClient.auth.admin.deleteUser(userId);
      throw new AppError(`Failed to create staff profile: ${profileError.message}`, "PROFILE_CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "users",
      action: "create",
      entityType: "profile",
      entityId: userId,
      newData: {
        full_name: parsed.fullName,
        email: parsed.email,
        role_slug: targetRole.slug,
        is_active: true,
      },
    });

    revalidatePath("/settings/users");
    return { ok: true, data: { id: userId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Update an existing employee's name, phone, role, or active status. */
export async function updateUserAction(
  input: UpdateUserInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("users:update");
    const parsed = updateUserSchema.parse(input);
    const supabase = await createClient();

    if (parsed.userId === actor.id && !parsed.isActive) {
      throw new AppError("You cannot deactivate your own active account", "SELF_DEACTIVATION", 400);
    }

    const [existingRes, roleRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, phone, role_id, is_active, roles(slug)")
        .eq("id", parsed.userId)
        .single(),
      supabase.from("roles").select("id, slug, name").eq("id", parsed.roleId).single(),
    ]);

    if (existingRes.error || !existingRes.data) {
      throw new AppError("User profile not found", "NOT_FOUND", 404);
    }
    if (roleRes.error || !roleRes.data) {
      throw new AppError("Selected role not found", "INVALID_ROLE", 400);
    }

    const existingRole = Array.isArray(existingRes.data.roles)
      ? existingRes.data.roles[0]
      : existingRes.data.roles;

    if (
      (existingRole?.slug === "super_admin" || roleRes.data.slug === "super_admin") &&
      actor.roleSlug !== "super_admin"
    ) {
      throw new AppError("Only Super Admins can modify or assign Super Admin accounts", "FORBIDDEN", 403);
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({
        full_name: parsed.fullName,
        phone: parsed.phone || null,
        role_id: parsed.roleId,
        is_active: parsed.isActive,
      })
      .eq("id", parsed.userId);

    if (updateError) {
      throw new AppError(`Failed to update user: ${updateError.message}`, "UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "users",
      action: "update",
      entityType: "profile",
      entityId: parsed.userId,
      oldData: {
        full_name: existingRes.data.full_name,
        phone: existingRes.data.phone,
        role_id: existingRes.data.role_id,
        is_active: existingRes.data.is_active,
      },
      newData: {
        full_name: parsed.fullName,
        phone: parsed.phone || null,
        role_id: parsed.roleId,
        is_active: parsed.isActive,
      },
    });

    revalidatePath("/settings/users");
    return { ok: true, data: { id: parsed.userId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Grant or revoke a permission on a role (requires settings:manage_roles). */
export async function toggleRolePermissionAction(
  input: ToggleRolePermissionInput
): Promise<ActionResult<{ updated: boolean }>> {
  try {
    const actor = await requirePermission("settings:manage_roles");
    const parsed = toggleRolePermissionSchema.parse(input);
    const supabase = await createClient();

    const { data: role, error: roleError } = await supabase
      .from("roles")
      .select("id, slug, name")
      .eq("id", parsed.roleId)
      .single();

    if (roleError || !role) {
      throw new AppError("Role not found", "NOT_FOUND", 404);
    }
    if (role.slug === "super_admin") {
      throw new AppError("Super Admin permissions are locked and cannot be modified", "PROTECTED_ROLE", 400);
    }

    // Scope check: prevent non-super_admin from granting permissions outside their own authorized scope
    if (parsed.enabled && actor.roleSlug !== "super_admin") {
      const { data: permRow } = await supabase
        .from("permissions")
        .select("code")
        .eq("id", parsed.permissionId)
        .single();
      if (!permRow || !actor.permissions.has(permRow.code as never)) {
        throw new AppError(
          "Cannot grant a permission outside your own authorized scope",
          "PRIVILEGE_ESCALATION_BLOCKED",
          403
        );
      }
    }

    if (parsed.enabled) {
      const { error } = await supabase
        .from("role_permissions")
        .upsert({ role_id: parsed.roleId, permission_id: parsed.permissionId });
      if (error) throw new AppError(error.message, "PERMISSION_GRANT_FAILED", 400);
    } else {
      const { error } = await supabase
        .from("role_permissions")
        .delete()
        .eq("role_id", parsed.roleId)
        .eq("permission_id", parsed.permissionId);
      if (error) throw new AppError(error.message, "PERMISSION_REVOKE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "settings",
      action: parsed.enabled ? "grant_permission" : "revoke_permission",
      entityType: "role_permission",
      entityId: parsed.roleId,
      newData: {
        role_slug: role.slug,
        permission_id: parsed.permissionId,
        enabled: parsed.enabled,
      },
    });

    revalidatePath("/settings/users");
    return { ok: true, data: { updated: true } };
  } catch (error) {
    return toActionError(error);
  }
}
