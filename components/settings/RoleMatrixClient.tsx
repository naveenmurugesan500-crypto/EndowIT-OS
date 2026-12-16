"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckSquare, Lock, Save, Shield, ShieldAlert, Square } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { saveRolePermissionMatrixAction } from "@/modules/settings/actions";
import type { PermissionItem, RoleWithPermissions } from "@/modules/users/queries";

interface RoleMatrixClientProps {
  roles: RoleWithPermissions[];
  permissions: PermissionItem[];
  actorRoleSlug: string;
  actorPermissionCodes: string[];
}

function inferActionCategory(action: string, code: string): string {
  const s = `${action} ${code}`.toLowerCase();
  if (s.includes("view") || s.includes("read") || s.includes("self")) return "View";
  if (s.includes("create")) return "Create";
  if (s.includes("edit") || s.includes("update") || s.includes("assign") || s.includes("transfer"))
    return "Edit";
  if (s.includes("delete") || s.includes("archive") || s.includes("reverse") || s.includes("void"))
    return "Delete / Reverse";
  if (s.includes("export")) return "Export";
  if (s.includes("approve") || s.includes("reconcile")) return "Approve";
  return "Manage";
}

export function RoleMatrixClient({
  roles,
  permissions,
  actorRoleSlug,
  actorPermissionCodes,
}: RoleMatrixClientProps) {
  const router = useRouter();
  const [selectedRoleId, setSelectedRoleId] = React.useState<string>(
    roles.find((r) => r.slug === "counselor")?.id ?? roles[0]?.id ?? ""
  );
  const [moduleFilter, setModuleFilter] = React.useState<string>("all");
  const [search, setSearch] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const selectedRole = React.useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? roles[0] ?? null,
    [roles, selectedRoleId]
  );

  const [draftOverrides, setDraftOverrides] = React.useState<Record<string, Set<string>>>({});

  const draftPermIds = React.useMemo(() => {
    if (!selectedRole) return new Set<string>();
    return draftOverrides[selectedRole.id] ?? new Set(selectedRole.permissionIds);
  }, [selectedRole, draftOverrides]);

  const actorPermSet = React.useMemo(() => new Set(actorPermissionCodes), [actorPermissionCodes]);

  const modules = React.useMemo(
    () => Array.from(new Set(permissions.map((p) => p.module))).sort(),
    [permissions]
  );

  const groupedPermissions = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, PermissionItem[]>();
    for (const perm of permissions) {
      if (moduleFilter !== "all" && perm.module !== moduleFilter) continue;
      if (
        q &&
        !perm.code.toLowerCase().includes(q) &&
        !(perm.description ?? "").toLowerCase().includes(q) &&
        !perm.module.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = map.get(perm.module) ?? [];
      list.push(perm);
      map.set(perm.module, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [permissions, moduleFilter, search]);

  const isLockedRole = selectedRole?.slug === "super_admin";

  const canModifyPermission = (perm: PermissionItem): boolean => {
    if (isLockedRole) return false;
    if (actorRoleSlug === "super_admin") return true;
    // Non-super_admin cannot grant permissions they do not hold themselves
    if (!draftPermIds.has(perm.id) && !actorPermSet.has(perm.code)) {
      return false;
    }
    return true;
  };

  const togglePerm = (perm: PermissionItem) => {
    if (!selectedRole || !canModifyPermission(perm)) return;
    const roleId = selectedRole.id;
    const base = draftOverrides[roleId] ?? new Set(selectedRole.permissionIds);
    const next = new Set(base);
    if (next.has(perm.id)) next.delete(perm.id);
    else next.add(perm.id);
    setDraftOverrides((prev) => ({ ...prev, [roleId]: next }));
  };

  const toggleModuleAll = (perms: PermissionItem[], enable: boolean) => {
    if (!selectedRole || isLockedRole) return;
    const roleId = selectedRole.id;
    const base = draftOverrides[roleId] ?? new Set(selectedRole.permissionIds);
    const next = new Set(base);
    for (const perm of perms) {
      if (!canModifyPermission(perm) && enable) continue;
      if (enable) next.add(perm.id);
      else next.delete(perm.id);
    }
    setDraftOverrides((prev) => ({ ...prev, [roleId]: next }));
  };

  const handleSave = async () => {
    if (!selectedRole || isLockedRole) return;
    setSaving(true);
    setFeedback(null);
    const res = await saveRolePermissionMatrixAction({
      roleId: selectedRole.id,
      permissionIds: Array.from(draftPermIds),
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setDraftOverrides((prev) => {
      const next = { ...prev };
      delete next[selectedRole.id];
      return next;
    });
    setFeedback({
      type: "ok",
      text: `Saved ${res.data.newCount} permissions for ${selectedRole.name} (${res.data.roleSlug}). Active sessions & Postgres RLS updated immediately.`,
    });
    router.refresh();
  };

  const dirtyCount = React.useMemo(() => {
    if (!selectedRole) return 0;
    const orig = new Set(selectedRole.permissionIds);
    let diff = 0;
    for (const id of draftPermIds) if (!orig.has(id)) diff++;
    for (const id of orig) if (!draftPermIds.has(id)) diff++;
    return diff;
  }, [selectedRole, draftPermIds]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Role-Based Access Control (RBAC) Matrix"
        description="Configure module-wise and action-wise access per role. Updates apply to server authorization, sidebar visibility, and PostgreSQL RLS."
      />

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Role Selector Column */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Academy Roles ({roles.length})
            </CardTitle>
            <CardDescription>Select a role to configure its permissions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {roles.map((role) => {
              const active = role.id === selectedRole?.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  data-testid={`role-select-${role.slug}`}
                  onClick={() => {
                    setSelectedRoleId(role.id);
                    setFeedback(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? "border-blue-500 bg-blue-50 text-blue-950"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      {role.name}
                      {role.slug === "super_admin" && (
                        <Lock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">{role.slug}</div>
                  </div>
                  <Badge variant={active ? "primary" : "default"}>
                    {role.permissionIds.length} grants
                  </Badge>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Right Permission Matrix Column */}
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                {selectedRole?.name} Permissions ({draftPermIds.size} selected)
              </CardTitle>
              <CardDescription>
                {selectedRole?.description ?? "Granular access controls grouped by module."}
              </CardDescription>
            </div>

            {selectedRole && !isLockedRole && (
              <Button
                type="button"
                disabled={saving || dirtyCount === 0}
                onClick={handleSave}
                data-testid="save-role-permissions-btn"
              >
                <Save className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {saving
                  ? "Saving..."
                  : dirtyCount > 0
                    ? `Save Changes (${dirtyCount})`
                    : "All Saved"}
              </Button>
            )}
          </CardHeader>

          <CardContent className="space-y-4">
            {isLockedRole && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>
                  <strong>Super Admin</strong> retains full platform permissions and cannot be modified or downgraded.
                </span>
              </div>
            )}

            {actorRoleSlug !== "super_admin" && !isLockedRole && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                Scope protection active: You can only grant permissions that are included in your own authorized scope.
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Input
                placeholder="Filter by module, code, or description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="max-w-xs"
              />
              <select
                aria-label="Filter by module"
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm capitalize"
              >
                <option value="all">All Modules</option>
                {modules.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="max-h-[600px] space-y-4 overflow-y-auto pr-1">
              {groupedPermissions.map(([moduleName, perms]) => {
                const enabledCount = perms.filter((p) => draftPermIds.has(p.id)).length;
                return (
                  <div key={moduleName} className="rounded-lg border border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                          {moduleName}
                        </span>
                        <span className="text-xs text-slate-500">
                          ({enabledCount}/{perms.length})
                        </span>
                      </div>
                      {!isLockedRole && (
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => toggleModuleAll(perms, true)}
                          >
                            Grant All
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => toggleModuleAll(perms, false)}
                          >
                            Revoke All
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="divide-y divide-slate-100">
                      {perms.map((perm) => {
                        const checked = draftPermIds.has(perm.id);
                        const allowed = canModifyPermission(perm);
                        const actionBadge = inferActionCategory(perm.action, perm.code);
                        return (
                          <button
                            key={perm.id}
                            type="button"
                            disabled={!allowed}
                            data-testid={`perm-toggle-${perm.code}`}
                            onClick={() => togglePerm(perm)}
                            className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left transition-colors ${
                              allowed
                                ? "hover:bg-slate-50"
                                : "cursor-not-allowed opacity-60"
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              {checked ? (
                                <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                              ) : (
                                <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                              )}
                              <div>
                                <div className="font-mono text-xs font-semibold text-slate-900">
                                  {perm.code}
                                </div>
                                {perm.description && (
                                  <div className="text-xs text-slate-500">{perm.description}</div>
                                )}
                              </div>
                            </div>
                            <Badge variant="default" className="shrink-0 text-[10px]">
                              {actionBadge}
                            </Badge>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
