import Link from "next/link";
import { BarChart3, GitBranch } from "lucide-react";
import { LeadsManager } from "@/components/crm/LeadsManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getLeadFormOptions, listLeads } from "@/modules/crm/leads/queries";
import { leadFilterSchema } from "@/modules/crm/leads/schemas";

export default async function CrmLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["crm.leads.view", "crm.leads.view_all", "crm:read", "crm:read_all"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view CRM leads.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = leadFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    stage: typeof rawParams.stage === "string" ? rawParams.stage : "all",
    priority: typeof rawParams.priority === "string" ? rawParams.priority : "all",
    source: typeof rawParams.source === "string" ? rawParams.source : "all",
    assignedTo: typeof rawParams.assignedTo === "string" ? rawParams.assignedTo : "all",
    courseId: typeof rawParams.courseId === "string" ? rawParams.courseId : "all",
    archived: rawParams.archived === "archived" ? "archived" : "active",
  });

  const [leadsData, options] = await Promise.all([listLeads(parsed), getLeadFormOptions()]);

  return (
    <div>
      <PageHeader
        title="CRM Lead Management"
        description="Capture, qualify, deduplicate, and assign academy inquiries."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasAnyPermission(user, ["crm.reports.view", "reports:read"]) ? (
              <Link
                href="/crm/dashboard"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                CRM Analytics
              </Link>
            ) : null}
            {hasAnyPermission(user, ["crm.pipeline.view", "crm:read"]) ? (
              <Link
                href="/crm/pipeline"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <GitBranch className="h-4 w-4" aria-hidden="true" />
                Kanban Pipeline
              </Link>
            ) : null}
          </div>
        }
      />

      <LeadsManager
        leads={leadsData.rows}
        totalCount={leadsData.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        stageFilter={parsed.stage}
        priorityFilter={parsed.priority}
        sourceFilter={parsed.source}
        assignedToFilter={parsed.assignedTo}
        courseIdFilter={parsed.courseId}
        archivedFilter={parsed.archived}
        options={options}
        canCreate={hasAnyPermission(user, ["crm.leads.create", "crm:create"])}
        canEdit={hasAnyPermission(user, ["crm.leads.edit", "crm:update"])}
        canEditAll={hasAnyPermission(user, ["crm.leads.edit_all", "crm:update_all"])}
        canAssign={hasAnyPermission(user, ["crm.leads.assign", "crm:update_all"])}
        canDelete={hasAnyPermission(user, ["crm.leads.delete", "crm:delete"])}
        currentUserId={user.id}
      />
    </div>
  );
}
