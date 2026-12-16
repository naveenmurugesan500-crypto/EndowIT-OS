import { redirect } from "next/navigation";
import { AcademicsAnalyticsClient } from "@/components/analytics/AcademicsAnalyticsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";
import { getAcademicsAnalyticsData } from "@/modules/analytics/queries";

export const dynamic = "force-dynamic";

export default async function AcademicsAnalyticsPage(context: {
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
  if (!hasPermission(user, "analytics.academics.view")) redirect("/analytics");

  const sp = await context.searchParams;
  const data = await getAcademicsAnalyticsData(sp);

  return (
    <AcademicsAnalyticsClient
      data={data}
      tabsAccess={getAnalyticsTabsAccess(user)}
    />
  );
}
