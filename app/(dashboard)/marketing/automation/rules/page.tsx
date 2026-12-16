import { redirect } from "next/navigation";
import { AutomationClient } from "@/components/marketing/AutomationClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAutomationAndRulesData } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function MarketingAutomationRulesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.automation.view")) redirect("/dashboard");

  const data = await listAutomationAndRulesData({ page: 1, pageSize: 20 });
  return (
    <AutomationClient
      mode="rules"
      {...data}
      canManage={hasPermission(user, "marketing.automation.manage")}
      canExecute={hasPermission(user, "marketing.automation.execute")}
    />
  );
}
