import { redirect } from "next/navigation";
import { NotificationsSettingsClient } from "@/components/settings/NotificationsSettingsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getEmailProviderPublicConfig } from "@/modules/notifications/email";
import { listDocumentEmailLogs } from "@/modules/settings/queries";

export const dynamic = "force-dynamic";

export default async function SettingsNotificationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (
    !hasAnyPermission(user, [
      "settings.notifications.manage",
      "settings:manage_roles",
      "hr.payroll.view",
      "finance.invoices.view",
    ])
  ) {
    redirect("/settings");
  }

  const [config, logs] = await Promise.all([
    getEmailProviderPublicConfig(),
    listDocumentEmailLogs(60),
  ]);

  const canManage = hasAnyPermission(user, [
    "settings.notifications.manage",
    "settings:manage_roles",
  ]);

  return <NotificationsSettingsClient config={config} logs={logs} canManage={canManage} />;
}
