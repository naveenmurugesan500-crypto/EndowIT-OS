import { redirect } from "next/navigation";
import { ManagementSummaryClient } from "@/components/analytics/ManagementSummaryClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getManagementSummaryData } from "@/modules/analytics/part2-queries";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";

export const dynamic = "force-dynamic";

export default async function ManagementSummaryPage(context: {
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
  if (!hasPermission(user, "analytics.management.view")) redirect("/analytics");

  const sp = await context.searchParams;
  const data = await getManagementSummaryData(sp, user);
  return <ManagementSummaryClient data={data} tabsAccess={getAnalyticsTabsAccess(user)} />;
}
