import { redirect } from "next/navigation";
import { AutomationClient } from "@/components/marketing/AutomationClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAutomationAndRulesData } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function MarketingAutomationLogsPage(context: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.automation.view")) redirect("/dashboard");

  const sp = await context.searchParams;
  const page = Math.max(Number(sp.page ?? 1) || 1, 1);
  const status = sp.status ?? "all";
  const data = await listAutomationAndRulesData({ status, page, pageSize: 25 });
  return (
    <AutomationClient
      mode="logs"
      {...data}
      statusFilter={status}
      canManage={hasPermission(user, "marketing.automation.manage")}
      canExecute={hasPermission(user, "marketing.automation.execute")}
    />
  );
}
