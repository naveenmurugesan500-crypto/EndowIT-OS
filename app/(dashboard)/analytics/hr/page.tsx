import { redirect } from "next/navigation";
import { HrAnalyticsClient } from "@/components/analytics/HrAnalyticsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getHrAnalyticsData } from "@/modules/analytics/part2-queries";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";

export const dynamic = "force-dynamic";

export default async function HrAnalyticsDashboardPage(context: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    branchId?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "analytics.hr.view")) redirect("/analytics");

  const sp = await context.searchParams;
  const data = await getHrAnalyticsData(sp);
  return <HrAnalyticsClient data={data} tabsAccess={getAnalyticsTabsAccess(user)} />;
}
