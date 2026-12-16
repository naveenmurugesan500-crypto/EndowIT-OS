import { redirect } from "next/navigation";
import { SettingsIntegrationsHubClient } from "@/components/settings/SettingsIntegrationsHubClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { listMarketingIntegrations } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function SettingsIntegrationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (
    !hasAnyPermission(user, [
      "settings.integrations.view",
      "marketing.integrations.view",
      "settings:manage_roles",
    ])
  ) {
    redirect("/settings");
  }

  const data = await listMarketingIntegrations();
  return <SettingsIntegrationsHubClient integrations={data.integrations} />;
}
