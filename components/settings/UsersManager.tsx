"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, ShieldCheck, UserPlus } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import {
  inviteUserAction,
  toggleRolePermissionAction,
  updateUserAction,
} from "@/modules/users/actions";
import { triggerDownload } from "@/lib/utils/download";
import {
  inviteUserSchema,
  updateUserSchema,
  type InviteUserInput,
  type UpdateUserInput,
} from "@/modules/users/schemas";
import type {
  PermissionItem,
  RoleWithPermissions,
  StaffUserRow,
} from "@/modules/users/queries";

interface UsersManagerProps {
  users: StaffUserRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  roleIdFilter: string;
  statusFilter: string;
  roles: RoleWithPermissions[];
  permissions: PermissionItem[];
  canCreate: boolean;
  canUpdate: boolean;
  canManageRoles: boolean;
  currentActorRoleSlug: string;
  currentActorId: string;
}

export function UsersManager({
  users,
  totalCount,
  page,
  pageSize,
  search,
  roleIdFilter,
  statusFilter,
  roles,
  permissions,
  canCreate,
  canUpdate,
  canManageRoles,
  currentActorRoleSlug,
  currentActorId,
}: UsersManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = React.useState<"users" | "matrix">("users");
  const [searchInput, setSearchInput] = React.useState(search);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<StaffUserRow | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );
  const [togglingKey, setTogglingKey] = React.useState<string | null>(null);

  const updateQueryParams = React.useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, val] of Object.entries(updates)) {
        if (!val || val === "all") {
          params.delete(key);
        } else {
          params.set(key, val);
        }
      }
      router.push(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== search) {
        updateQueryParams({ search: searchInput || null, page: "1" });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, search, updateQueryParams]);

  const assignableRoles = React.useMemo(
    () =>
      roles.filter((r) => currentActorRoleSlug === "super_admin" || r.slug !== "super_admin"),
    [roles, currentActorRoleSlug]
  );

  // Invite form
  const inviteForm = useForm<InviteUserInput>({
    resolver: zodResolver(inviteUserSchema),
    defaultValues: {
      fullName: "",
      email: "",
      phone: "",
      roleId: assignableRoles[0]?.id ?? "",
      temporaryPassword: "",
    },
  });

  // Edit form
  const editForm = useForm<UpdateUserInput>({
    resolver: zodResolver(updateUserSchema),
  });

  React.useEffect(() => {
    if (editingUser) {
      editForm.reset({
        userId: editingUser.id,
        fullName: editingUser.full_name,
        phone: editingUser.phone ?? "",
        roleId: editingUser.role_id,
        isActive: editingUser.is_active,
      });
    }
  }, [editingUser, editForm]);

  const onInviteSubmit = async (values: InviteUserInput) => {
    setFeedback(null);
    const result = await inviteUserAction(values);
    if (!result.ok) {
      setFeedback({ type: "err", message: result.error });
      return;
    }
    setInviteOpen(false);
    inviteForm.reset();
    setFeedback({ type: "ok", message: `Staff account created for ${values.fullName}.` });
    router.refresh();
  };

  const onEditSubmit = async (values: UpdateUserInput) => {
    setFeedback(null);
    const result = await updateUserAction(values);
    if (!result.ok) {
      setFeedback({ type: "err", message: result.error });
      return;
    }
    setEditingUser(null);
    setFeedback({ type: "ok", message: `Updated profile for ${values.fullName}.` });
    router.refresh();
  };

  const handleTogglePermission = async (
    roleId: string,
    permissionId: string,
    currentlyEnabled: boolean
  ) => {
    if (!canManageRoles) return;
    const key = `${roleId}:${permissionId}`;
    setTogglingKey(key);
    setFeedback(null);
    try {
      const result = await toggleRolePermissionAction({
        roleId,
        permissionId,
        enabled: !currentlyEnabled,
      });
      if (!result.ok) {
        setFeedback({ type: "err", message: result.error });
      } else {
        router.refresh();
      }
    } finally {
      setTogglingKey(null);
    }
  };

  const handleExport = (format: "csv" | "xlsx") => {
    const params = new URLSearchParams();
    params.set("format", format);
    if (search) params.set("search", search);
    if (roleIdFilter !== "all") params.set("roleId", roleIdFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    triggerDownload(`/api/exports/users?${params.toString()}`);
  };

  const columns: DataTableColumn<StaffUserRow>[] = [
    {
      key: "full_name",
      header: "Staff Member",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">
            {row.full_name}{" "}
            {row.id === currentActorId ? (
              <Badge variant="primary" className="ml-1">
                You
              </Badge>
            ) : null}
          </div>
          <div className="text-xs text-slate-500">{row.email}</div>
        </div>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      cell: (row) => <span className="font-mono text-xs">{row.phone || "—"}</span>,
    },
    {
      key: "role",
      header: "Role",
      cell: (row) => <Badge variant="default">{row.role_name}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.is_active ? "active" : "inactive"} />,
    },
    {
      key: "created_at",
      header: "Added (IST)",
      cell: (row) => <DateTimeText value={row.created_at} className="text-xs text-slate-500" />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => {
        const lockedSuperAdmin =
          row.role_slug === "super_admin" && currentActorRoleSlug !== "super_admin";
        if (!canUpdate || lockedSuperAdmin) {
          return <span className="text-xs text-slate-400">—</span>;
        }
        return (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setEditingUser(row)}
            aria-label={`Edit ${row.full_name}`}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </Button>
        );
      },
    },
  ];

  // Group permissions by module for matrix tab
  const permissionsByModule = React.useMemo(() => {
    const map = new Map<string, PermissionItem[]>();
    for (const perm of permissions) {
      const list = map.get(perm.module) ?? [];
      list.push(perm);
      map.set(perm.module, list);
    }
    return Array.from(map.entries());
  }, [permissions]);

  return (
    <div className="space-y-4">
      {feedback ? (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={
            feedback.type === "err"
              ? "rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          }
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="User management views" className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "users"}
            onClick={() => setActiveTab("users")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              activeTab === "users"
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Staff Directory ({totalCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "matrix"}
            onClick={() => setActiveTab("matrix")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              activeTab === "matrix"
                ? "bg-blue-600 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Role Permissions Matrix
          </button>
        </div>

        {canCreate && activeTab === "users" ? (
          <Button type="button" onClick={() => setInviteOpen(true)}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Add Staff User
          </Button>
        ) : null}
      </div>

      {activeTab === "users" ? (
        <DataTable
          caption="EndowIT Academy staff accounts and roles"
          columns={columns}
          rows={users}
          rowKey={(r) => r.id}
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Search by name or email..."
          filterSlot={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter by role"
                value={roleIdFilter}
                onChange={(e) => updateQueryParams({ roleId: e.target.value, page: "1" })}
                className="w-44"
              >
                <option value="all">All Roles</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => updateQueryParams({ status: e.target.value, page: "1" })}
                className="w-36"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </div>
          }
          onExportCsv={() => handleExport("csv")}
          onExportXlsx={() => handleExport("xlsx")}
          page={page}
          pageSize={pageSize}
          totalCount={totalCount}
          onPageChange={(nextPage) => updateQueryParams({ page: String(nextPage) })}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>RBAC Role Permission Matrix</CardTitle>
            <CardDescription>
              {canManageRoles
                ? "Toggle individual module permissions per role. Super Admin permissions are locked on."
                : "Read-only view of configured role permissions."}
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="border-b border-slate-200 px-4 py-3 font-semibold">
                    Module / Permission
                  </th>
                  {roles.map((role) => (
                    <th
                      key={role.id}
                      scope="col"
                      className="border-b border-slate-200 px-3 py-3 text-center font-semibold whitespace-nowrap"
                    >
                      {role.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {permissionsByModule.map(([moduleName, perms]) =>
                  perms.map((perm, idx) => (
                    <tr key={perm.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        {idx === 0 ? (
                          <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-600">
                            {moduleName}
                          </div>
                        ) : null}
                        <div className="font-mono text-slate-800">{perm.code}</div>
                        {perm.description ? (
                          <div className="text-[11px] text-slate-500">{perm.description}</div>
                        ) : null}
                      </td>
                      {roles.map((role) => {
                        const enabled =
                          role.slug === "super_admin" || role.permissionIds.includes(perm.id);
                        const disabled =
                          !canManageRoles ||
                          role.slug === "super_admin" ||
                          togglingKey === `${role.id}:${perm.id}`;
                        return (
                          <td key={role.id} className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              aria-label={`${role.name}: ${perm.code}`}
                              checked={enabled}
                              disabled={disabled}
                              onChange={() => handleTogglePermission(role.id, perm.id, enabled)}
                              className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-50"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Invite User Modal */}
      <ModalDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Add Staff User"
        description="Provision an EndowIT Academy employee account and assign their role."
      >
        <form onSubmit={inviteForm.handleSubmit(onInviteSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="invite-name">Full Name</Label>
            <Input
              id="invite-name"
              autoFocus
              placeholder="Priya Sharma"
              {...inviteForm.register("fullName")}
            />
            {inviteForm.formState.errors.fullName ? (
              <p className="text-xs text-rose-600">
                {inviteForm.formState.errors.fullName.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="invite-email">Work Email</Label>
            <Input
              id="invite-email"
              type="email"
              placeholder="priya@endowit.in"
              {...inviteForm.register("email")}
            />
            {inviteForm.formState.errors.email ? (
              <p className="text-xs text-rose-600">
                {inviteForm.formState.errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="invite-phone">Mobile Number (Optional)</Label>
              <Input
                id="invite-phone"
                placeholder="9876543210"
                {...inviteForm.register("phone")}
              />
              {inviteForm.formState.errors.phone ? (
                <p className="text-xs text-rose-600">
                  {inviteForm.formState.errors.phone.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-role">Role</Label>
              <Select id="invite-role" {...inviteForm.register("roleId")}>
                {assignableRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="invite-password">Temporary Password</Label>
            <Input
              id="invite-password"
              type="password"
              placeholder="Minimum 8 characters"
              {...inviteForm.register("temporaryPassword")}
            />
            {inviteForm.formState.errors.temporaryPassword ? (
              <p className="text-xs text-rose-600">
                {inviteForm.formState.errors.temporaryPassword.message}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={inviteForm.formState.isSubmitting}>
              {inviteForm.formState.isSubmitting ? "Creating..." : "Create Staff User"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit User Modal */}
      <ModalDialog
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title="Edit Staff User"
        description={editingUser ? editingUser.email : undefined}
      >
        <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="edit-name">Full Name</Label>
            <Input id="edit-name" autoFocus {...editForm.register("fullName")} />
            {editForm.formState.errors.fullName ? (
              <p className="text-xs text-rose-600">
                {editForm.formState.errors.fullName.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-phone">Phone</Label>
            <Input id="edit-phone" {...editForm.register("phone")} />
            {editForm.formState.errors.phone ? (
              <p className="text-xs text-rose-600">{editForm.formState.errors.phone.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-role">Assigned Role</Label>
            <Select id="edit-role" {...editForm.register("roleId")}>
              {assignableRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              id="edit-active"
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
              disabled={editingUser?.id === currentActorId}
              {...editForm.register("isActive")}
            />
            <Label htmlFor="edit-active">Account Active</Label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingUser(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={editForm.formState.isSubmitting}>
              {editForm.formState.isSubmitting ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
