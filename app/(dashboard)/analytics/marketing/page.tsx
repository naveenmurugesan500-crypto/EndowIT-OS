import { redirect } from "next/navigation";
import { MarketingAnalyticsClient } from "@/components/analytics/MarketingAnalyticsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";
import { getMarketingAnalyticsData } from "@/modules/analytics/queries";

export const dynamic = "force-dynamic";

export default async function MarketingAnalyticsDashboardPage(context: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    branchId?: string;
    courseId?: string;
    campaignId?: string;
    sourceId?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "analytics.marketing.view")) redirect("/analytics");

  const sp = await context.searchParams;
  const data = await getMarketingAnalyticsData(sp);

  return (
    <MarketingAnalyticsClient
      data={data}
      tabsAccess={getAnalyticsTabsAccess(user)}
    />
  );
}
