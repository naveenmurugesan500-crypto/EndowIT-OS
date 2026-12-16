import { redirect } from "next/navigation";
import { FinanceAnalyticsClient } from "@/components/analytics/FinanceAnalyticsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getFinanceAnalyticsData } from "@/modules/analytics/part2-queries";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";

export const dynamic = "force-dynamic";

export default async function FinanceAnalyticsPage(context: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    branchId?: string;
    courseId?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "analytics.finance.view")) redirect("/analytics");

  const sp = await context.searchParams;
  const data = await getFinanceAnalyticsData(sp);
  return <FinanceAnalyticsClient data={data} tabsAccess={getAnalyticsTabsAccess(user)} />;
}
