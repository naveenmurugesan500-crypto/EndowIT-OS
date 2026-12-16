import { redirect } from "next/navigation";
import { ReportsCenterClient } from "@/components/analytics/ReportsCenterClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { normalizeFilterUuid, resolveAnalyticsRange } from "@/modules/analytics/filters";
import { getAnalyticsTabsAccess } from "@/modules/analytics/permissions";
import { getAnalyticsFilterOptions } from "@/modules/analytics/queries";
import { ANALYTICS_REPORT_CATALOG } from "@/modules/analytics/reports-engine";

export const dynamic = "force-dynamic";

export default async function AnalyticsReportsPage(context: {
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
  if (!hasPermission(user, "analytics.reports.export")) redirect("/analytics");

  const sp = await context.searchParams;
  const range = resolveAnalyticsRange(sp);
  const filters = await getAnalyticsFilterOptions();

  // Only show reports the signed-in role has permission to export
  const authorizedReports = ANALYTICS_REPORT_CATALOG.filter((rep) =>
    hasAnyPermission(user, [...rep.requiredPermissionsAny])
  );

  return (
    <ReportsCenterClient
      reports={authorizedReports}
      preset={range.preset}
      fromDate={range.fromDate}
      toDate={range.toDate}
      filters={filters}
      selected={{
        branchId: normalizeFilterUuid(sp.branchId) ?? "all",
        courseId: normalizeFilterUuid(sp.courseId) ?? "all",
        campaignId: normalizeFilterUuid(sp.campaignId) ?? "all",
        sourceId: normalizeFilterUuid(sp.sourceId) ?? "all",
      }}
      tabsAccess={getAnalyticsTabsAccess(user)}
    />
  );
}
