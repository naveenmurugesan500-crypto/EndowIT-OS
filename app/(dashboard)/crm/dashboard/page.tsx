import Link from "next/link";
import { GitBranch, Users } from "lucide-react";
import { CrmAnalyticsDashboard } from "@/components/crm/CrmAnalyticsDashboard";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getCrmAnalyticsData } from "@/modules/crm/dashboard/queries";

export default async function CrmDashboardPage() {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["crm.reports.view", "crm.leads.view", "reports:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view CRM analytics.
        </CardContent>
      </Card>
    );
  }

  const data = await getCrmAnalyticsData();

  return (
    <div>
      <PageHeader
        title="CRM Analytics Dashboard"
        description="Live inquiry funnel, counsellor conversion performance, and source attribution."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/crm"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              Leads Directory
            </Link>
            <Link
              href="/crm/pipeline"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              Sales Pipeline
            </Link>
          </div>
        }
      />

      <CrmAnalyticsDashboard data={data} />
    </div>
  );
}
