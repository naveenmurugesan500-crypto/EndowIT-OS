import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/session";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import type { AuditFilterInput, UserFilterInput } from "./schemas";

export interface StaffUserRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  role_id: string;
  created_at: string;
  role_slug: string;
  role_name: string;
}

export interface RoleWithPermissions {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  is_system: boolean;
  permissionIds: string[];
}

export interface PermissionItem {
  id: string;
  module: string;
  action: string;
  code: string;
  description: string | null;
}

export interface AuditLogRow {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  module: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

/** Query paginated staff user profiles with role metadata. */
export async function listUsers(filter: UserFilterInput) {
  await requirePermission("users:read");
  const supabase = await createClient();

  let query = supabase
    .from("profiles")
    .select(
      `
      id,
      full_name,
      email,
      phone,
      is_active,
      role_id,
      created_at,
      roles (
        slug,
        name
      )
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false });

  if (filter.search) {
    const term = sanitizePostgrestSearch(filter.search);
    if (term) {
      query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`);
    }
  }
  if (filter.roleId && filter.roleId !== "all") {
    query = query.eq("role_id", filter.roleId);
  }
  if (filter.status === "active") {
    query = query.eq("is_active", true);
  } else if (filter.status === "inactive") {
    query = query.eq("is_active", false);
  }

  const from = (filter.page - 1) * filter.pageSize;
  const to = from + filter.pageSize - 1;

  const { data, count, error } = await query.range(from, to);
  if (error) {
    throw new Error(`Failed to load users: ${error.message}`);
  }

  const rows: StaffUserRow[] = (data ?? []).map((item) => {
    const role = Array.isArray(item.roles) ? item.roles[0] : item.roles;
    return {
      id: item.id,
      full_name: item.full_name,
      email: item.email,
      phone: item.phone,
      is_active: item.is_active,
      role_id: item.role_id,
      created_at: item.created_at,
      role_slug: role?.slug ?? "viewer",
      role_name: role?.name ?? "Viewer",
    };
  });

  return {
    rows,
    totalCount: count ?? 0,
  };
}

/** Load all roles, permissions, and current role-permission mappings. */
export async function listRolesAndPermissions() {
  await requirePermission("users:read");
  const supabase = await createClient();

  const [rolesRes, permsRes, grantsRes] = await Promise.all([
    supabase
      .from("roles")
      .select("id, slug, name, description, is_system")
      .order("name", { ascending: true }),
    supabase
      .from("permissions")
      .select("id, module, action, code, description")
      .order("module", { ascending: true })
      .order("code", { ascending: true }),
    supabase.from("role_permissions").select("role_id, permission_id"),
  ]);

  if (rolesRes.error) throw new Error(`Failed to load roles: ${rolesRes.error.message}`);
  if (permsRes.error) throw new Error(`Failed to load permissions: ${permsRes.error.message}`);
  if (grantsRes.error) throw new Error(`Failed to load role grants: ${grantsRes.error.message}`);

  const grantsByRole = new Map<string, string[]>();
  for (const grant of grantsRes.data ?? []) {
    const list = grantsByRole.get(grant.role_id) ?? [];
    list.push(grant.permission_id);
    grantsByRole.set(grant.role_id, list);
  }

  const roles: RoleWithPermissions[] = (rolesRes.data ?? []).map((role) => ({
    ...role,
    permissionIds: grantsByRole.get(role.id) ?? [],
  }));

  return {
    roles,
    permissions: (permsRes.data ?? []) as PermissionItem[],
  };
}

/** Query immutable audit logs with actor metadata and filters. */
export async function listAuditLogs(filter: AuditFilterInput) {
  await requirePermission("audit:read");
  const supabase = await createClient();

  let query = supabase
    .from("audit_logs")
    .select(
      `
      id,
      actor_id,
      module,
      action,
      entity_type,
      entity_id,
      old_data,
      new_data,
      ip_address,
      created_at,
      profiles (
        full_name,
        email
      )
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false });

  if (filter.module && filter.module !== "all") {
    query = query.eq("module", filter.module);
  }
  if (filter.search) {
    const term = sanitizePostgrestSearch(filter.search);
    if (term) {
      query = query.or(`action.ilike.%${term}%,entity_type.ilike.%${term}%,module.ilike.%${term}%`);
    }
  }

  const from = (filter.page - 1) * filter.pageSize;
  const to = from + filter.pageSize - 1;
  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw new Error(`Failed to load audit logs: ${error.message}`);
  }

  const rows: AuditLogRow[] = (data ?? []).map((row) => {
    const actor = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      id: row.id,
      actor_id: row.actor_id,
      actor_name: actor?.full_name ?? "System",
      actor_email: actor?.email ?? null,
      module: row.module,
      action: row.action,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      old_data: row.old_data as Record<string, unknown> | null,
      new_data: row.new_data as Record<string, unknown> | null,
      ip_address: row.ip_address,
      created_at: row.created_at,
    };
  });

  return {
    rows,
    totalCount: count ?? 0,
  };
}
