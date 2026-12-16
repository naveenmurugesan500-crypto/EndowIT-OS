import * as React from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getEffectiveUiPreferences } from "@/lib/customization/queries";
import { UiPreferencesProvider } from "@/components/providers/UiPreferencesProvider";
import { AppShell } from "@/components/shared/AppShell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [profile, uiPrefs] = await Promise.all([
    getCurrentUser(),
    getEffectiveUiPreferences(),
  ]);

  if (!profile) {
    redirect("/login");
  }

  if (!profile.isActive) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-xl border border-rose-200 bg-white p-6 text-center shadow-xs">
          <h1 className="text-lg font-semibold text-slate-900">Account Deactivated</h1>
          <p className="mt-2 text-sm text-slate-600">
            Your EndowIT OS staff profile is currently inactive. Please contact an Academy Admin.
          </p>
        </div>
      </main>
    );
  }

  const canManageOrg = hasAnyPermission(profile, [
    "settings.appearance.manage",
    "settings.general.manage",
    "settings:manage_roles",
  ]);

  return (
    <UiPreferencesProvider
      initialEffective={uiPrefs.effective}
      initialOrgDefaults={uiPrefs.orgDefaults}
      initialUserOverrides={uiPrefs.userOverrides}
      canManageOrg={canManageOrg}
    >
      <AppShell
        user={{
          fullName: profile.fullName,
          email: profile.email,
          roleName: profile.roleName,
          roleSlug: profile.roleSlug,
          permissions: Array.from(profile.permissions),
        }}
      >
        {children}
      </AppShell>
    </UiPreferencesProvider>
  );
}
