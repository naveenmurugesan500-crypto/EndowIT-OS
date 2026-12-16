import { redirect } from "next/navigation";
import { IntegrationDetailClient } from "@/components/marketing/IntegrationDetailClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getIntegrationDetail } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function SettingsN8nIntegrationPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasAnyPermission(user, ["settings.integrations.view", "marketing.integrations.view"])) {
    redirect("/settings");
  }

  const data = await getIntegrationDetail("n8n");
  return (
    <IntegrationDetailClient
      provider="n8n"
      {...data}
      canManage={hasAnyPermission(user, [
        "settings.integrations.manage",
        "marketing.integrations.manage",
      ])}
    />
  );
}
