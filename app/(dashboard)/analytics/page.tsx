import { redirect } from "next/navigation";
import { AnalyticsOverviewClient } from "@/components/analytics/AnalyticsOverviewClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";
import { getAnalyticsOverviewData } from "@/modules/analytics/queries";

export const dynamic = "force-dynamic";

export default async function AnalyticsOverviewPage(context: {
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
  if (!hasPermission(user, "analytics.view")) redirect("/dashboard");

  const sp = await context.searchParams;
  const data = await getAnalyticsOverviewData(sp);

  return (
    <AnalyticsOverviewClient
      data={data}
      tabsAccess={getAnalyticsTabsAccess(user)}
    />
  );
}
