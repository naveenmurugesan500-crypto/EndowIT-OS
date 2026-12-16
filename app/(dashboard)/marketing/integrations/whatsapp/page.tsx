import { redirect } from "next/navigation";
import { IntegrationDetailClient } from "@/components/marketing/IntegrationDetailClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getIntegrationDetail } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function WhatsappIntegrationPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.integrations.view")) redirect("/dashboard");

  const data = await getIntegrationDetail("whatsapp");
  return (
    <IntegrationDetailClient
      provider="whatsapp"
      {...data}
      canManage={hasPermission(user, "marketing.integrations.manage")}
    />
  );
}
