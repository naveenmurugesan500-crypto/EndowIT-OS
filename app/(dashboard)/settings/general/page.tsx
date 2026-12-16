import { redirect } from "next/navigation";
import { GeneralSettingsClient } from "@/components/settings/GeneralSettingsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getOrganizationSettings } from "@/modules/notifications/email";

export const dynamic = "force-dynamic";

export default async function GeneralSettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasAnyPermission(user, ["settings.general.manage", "settings:manage_roles"])) {
    redirect("/settings");
  }

  const org = await getOrganizationSettings();
  return <GeneralSettingsClient initial={org} canManage={true} />;
}
