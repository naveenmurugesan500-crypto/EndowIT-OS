import { redirect } from "next/navigation";
import { CampaignsAnalyticsClient } from "@/components/marketing/CampaignsAnalyticsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listMarketingCampaignsAndAnalytics } from "@/modules/marketing/queries";

export const dynamic = "force-dynamic";

export default async function MarketingAnalyticsPage(context: {
  searchParams: Promise<{ platform?: string; search?: string; page?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!hasPermission(user, "marketing.analytics.view")) redirect("/dashboard");

  const sp = await context.searchParams;
  const page = Math.max(Number(sp.page ?? 1) || 1, 1);
  const data = await listMarketingCampaignsAndAnalytics({
    platform: sp.platform ?? "all",
    search: sp.search ?? "",
    page,
    pageSize: 20,
  });

  return (
    <CampaignsAnalyticsClient
      mode="analytics"
      rows={data.rows}
      totalCount={data.totalCount}
      page={data.page}
      pageSize={data.pageSize}
      courses={data.courses}
      branches={data.branches}
      platformComparison={data.platformComparison}
      coursePerformance={data.coursePerformance}
      dailyMetrics={data.dailyMetrics}
      initialSearch={sp.search ?? ""}
      initialPlatform={sp.platform ?? "all"}
      canManage={hasPermission(user, "marketing.campaigns.manage")}
    />
  );
}
