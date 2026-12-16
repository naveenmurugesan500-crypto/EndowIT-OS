import { redirect } from "next/navigation";
import { MarketingSettingsClient } from "@/components/marketing/MarketingSettingsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listMarketingSettingsData } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function MarketingSettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.settings.manage")) redirect("/dashboard");

  const data = await listMarketingSettingsData();
  return (
    <MarketingSettingsClient
      templates={data.templates}
      integrations={data.integrations}
      canManage={hasPermission(user, "marketing.settings.manage")}
    />
  );
}
