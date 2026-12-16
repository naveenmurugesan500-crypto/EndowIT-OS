import { redirect } from "next/navigation";
import { IntegrationDetailClient } from "@/components/marketing/IntegrationDetailClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getIntegrationDetail } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function N8nIntegrationPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.integrations.view")) redirect("/dashboard");

  const data = await getIntegrationDetail("n8n");
  return (
    <IntegrationDetailClient
      provider="n8n"
      {...data}
      canManage={hasPermission(user, "marketing.integrations.manage")}
    />
  );
}
