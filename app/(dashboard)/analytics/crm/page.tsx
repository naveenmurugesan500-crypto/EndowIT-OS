import { redirect } from "next/navigation";
import { CrmAnalyticsClient } from "@/components/analytics/CrmAnalyticsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";
import { getCrmAnalyticsData } from "@/modules/analytics/queries";

export const dynamic = "force-dynamic";

export default async function CrmAnalyticsPage(context: {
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
  if (!hasPermission(user, "analytics.crm.view")) redirect("/analytics");

  const sp = await context.searchParams;
  const data = await getCrmAnalyticsData(sp);

  return (
    <CrmAnalyticsClient
      data={data}
      tabsAccess={getAnalyticsTabsAccess(user)}
    />
  );
}
