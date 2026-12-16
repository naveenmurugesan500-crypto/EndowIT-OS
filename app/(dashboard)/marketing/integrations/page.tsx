import { redirect } from "next/navigation";
import { IntegrationsHubClient } from "@/components/marketing/IntegrationsHubClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listMarketingIntegrations } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function MarketingIntegrationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.integrations.view")) redirect("/dashboard");

  const data = await listMarketingIntegrations();
  return <IntegrationsHubClient integrations={data.integrations} />;
}
