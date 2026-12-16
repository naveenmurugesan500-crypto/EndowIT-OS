import { redirect } from "next/navigation";
import { RoleMatrixClient } from "@/components/settings/RoleMatrixClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listRolesAndPermissions } from "@/modules/users/queries";

export const dynamic = "force-dynamic";

export default async function SettingsRolesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "settings:manage_roles")) {
    redirect("/settings");
  }

  const data = await listRolesAndPermissions();
  return (
    <RoleMatrixClient
      roles={data.roles}
      permissions={data.permissions}
      actorRoleSlug={user.roleSlug}
      actorPermissionCodes={Array.from(user.permissions)}
    />
  );
}
