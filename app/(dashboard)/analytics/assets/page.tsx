import { redirect } from "next/navigation";
import { AssetsAnalyticsClient } from "@/components/analytics/AssetsAnalyticsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getAssetAnalyticsData } from "@/modules/analytics/part2-queries";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";

export const dynamic = "force-dynamic";

export default async function AssetsAnalyticsPage(context: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    branchId?: string;
  }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "analytics.assets.view")) redirect("/analytics");

  const sp = await context.searchParams;
  const data = await getAssetAnalyticsData(sp);
  return <AssetsAnalyticsClient data={data} tabsAccess={getAnalyticsTabsAccess(user)} />;
}
