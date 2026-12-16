import Link from "next/link";
import { ArrowRight, Download, FileSpreadsheet, Landmark, Package } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { ANALYTICS_REPORT_CATALOG } from "@/modules/analytics/report-catalog";
import { getISTTodayISO } from "@/lib/utils/date";

export const dynamic = "force-dynamic";

export default async function ReportsHubPage() {
  const user = await requireAuth();
  const canAnalyticsReports = hasPermission(user, "analytics.reports.export");
  const canFinanceReports = hasAnyPermission(user, ["finance.reports.view", "finance.journals.view"]);
  const canAssetReports = hasPermission(user, "assets.reports.view");

  const authorizedCatalog = canAnalyticsReports
    ? ANALYTICS_REPORT_CATALOG.filter((rep) =>
        hasAnyPermission(user, [...rep.requiredPermissionsAny])
      )
    : [];

  const today = getISTTodayISO();
  const defaultParams = new URLSearchParams({
    preset: "last_30_days",
    to: today,
  }).toString();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academy Reports Hub"
        description="Unified directory for Analytics exports (CSV, Excel, PDF), Financial Statements, and Asset Reports."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        {canAnalyticsReports && (
          <Link href="/analytics/reports" className="group block">
            <Card className="h-full transition-colors group-hover:border-blue-400">
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base group-hover:text-blue-700">
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Analytics Reports Center
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </CardTitle>
                <CardDescription>
                  Filtered CSV, XLSX & PDF exports for Leads, Admissions, Revenue, HR & Marketing.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        )}

        {canFinanceReports && (
          <Link href="/finance/reports" className="group block">
            <Card className="h-full transition-colors group-hover:border-blue-400">
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base group-hover:text-blue-700">
                  <span className="flex items-center gap-2">
                    <Landmark className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Financial Statements
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </CardTitle>
                <CardDescription>
                  Trial Balance, Profit & Loss, Balance Sheet, and Receivables/Payables reports.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        )}

        {canAssetReports && (
          <Link href="/assets/reports" className="group block">
            <Card className="h-full transition-colors group-hover:border-blue-400">
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base group-hover:text-blue-700">
                  <span className="flex items-center gap-2">
                    <Package className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Asset & Maintenance Reports
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </CardTitle>
                <CardDescription>
                  Equipment valuation, branch distribution, warranty alerts, and repair costs.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        )}
      </div>

      {authorizedCatalog.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Quick Operational Exports ({authorizedCatalog.length} Reports)
            </CardTitle>
            <CardDescription>
              Last 30 days quick downloads. Open{" "}
              <Link href="/analytics/reports" className="font-medium text-blue-600 hover:underline">
                Analytics Reports Center
              </Link>{" "}
              to customize date, branch, course, or campaign filters.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {authorizedCatalog.map((rep) => (
              <div
                key={rep.key}
                className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{rep.title}</h3>
                    <Badge variant="info">{rep.category}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{rep.description}</p>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  <a
                    href={`/api/analytics/reports/export?report=${rep.key}&format=csv&${defaultParams}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    CSV
                  </a>
                  <a
                    href={`/api/analytics/reports/export?report=${rep.key}&format=xlsx&${defaultParams}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    Excel
                  </a>
                  <a
                    href={`/api/analytics/reports/export?report=${rep.key}&format=pdf&${defaultParams}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    PDF
                  </a>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : !canFinanceReports && !canAssetReports ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">No Exportable Reports Permitted</CardTitle>
            <CardDescription>
              Your role ({user.roleName}) currently does not hold report export permissions.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-slate-600">
            Contact an Academy Admin if you require access to Analytics, Finance, or Asset reports.
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
