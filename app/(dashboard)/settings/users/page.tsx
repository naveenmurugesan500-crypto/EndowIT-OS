import { PageHeader } from "@/components/shared/PageHeader";
import { UsersManager } from "@/components/settings/UsersManager";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listRolesAndPermissions, listUsers } from "@/modules/users/queries";
import { userFilterSchema } from "@/modules/users/schemas";

export default async function SettingsUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasPermission(user, "users:read")) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission (`users:read`) to view staff user accounts.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = userFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    roleId: typeof rawParams.roleId === "string" ? rawParams.roleId : "all",
    status: typeof rawParams.status === "string" ? rawParams.status : "all",
  });

  const [usersData, rbacData] = await Promise.all([
    listUsers(parsed),
    listRolesAndPermissions(),
  ]);

  return (
    <div>
      <PageHeader
        title="Users & Permission Management"
        description="Manage EndowIT Academy staff accounts, roles, and database-enforced RBAC grants."
      />

      <UsersManager
        users={usersData.rows}
        totalCount={usersData.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        roleIdFilter={parsed.roleId}
        statusFilter={parsed.status}
        roles={rbacData.roles}
        permissions={rbacData.permissions}
        canCreate={hasPermission(user, "users:create")}
        canUpdate={hasPermission(user, "users:update")}
        canManageRoles={hasPermission(user, "settings:manage_roles")}
        currentActorRoleSlug={user.roleSlug}
        currentActorId={user.id}
      />
    </div>
  );
}
