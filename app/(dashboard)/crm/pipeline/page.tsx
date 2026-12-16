import Link from "next/link";
import { List } from "lucide-react";
import { PipelineBoard } from "@/components/crm/PipelineBoard";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getLeadFormOptions } from "@/modules/crm/leads/queries";
import { getPipelineBoardData } from "@/modules/crm/pipeline/queries";
import { pipelineFilterSchema } from "@/modules/crm/pipeline/schemas";

export default async function CrmPipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["crm.pipeline.view", "crm.leads.view", "crm:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view the CRM sales pipeline.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = pipelineFilterSchema.parse({
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    priority: typeof rawParams.priority === "string" ? rawParams.priority : "all",
    source: typeof rawParams.source === "string" ? rawParams.source : "all",
    assignedTo: typeof rawParams.assignedTo === "string" ? rawParams.assignedTo : "all",
    courseId: typeof rawParams.courseId === "string" ? rawParams.courseId : "all",
  });

  const [columns, options] = await Promise.all([
    getPipelineBoardData(parsed),
    getLeadFormOptions(),
  ]);

  return (
    <div>
      <PageHeader
        title="Sales Pipeline"
        description="Interactive 10-stage Kanban board with status history and lead-to-student conversion."
        actions={
          <Link
            href="/crm"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <List className="h-4 w-4" aria-hidden="true" />
            Leads Table
          </Link>
        }
      />

      <PipelineBoard
        columns={columns}
        options={options}
        filters={parsed}
        canManage={hasAnyPermission(user, ["crm.pipeline.manage", "crm.leads.edit_all", "crm:update"])}
        canEditAll={hasAnyPermission(user, ["crm.leads.edit_all", "crm:update_all"])}
        canAssignFilter={hasAnyPermission(user, ["crm.leads.assign", "crm.leads.view_all", "crm:read_all"])}
        canConvertStudent={hasAnyPermission(user, ["students:create"])}
        currentUserId={user.id}
      />
    </div>
  );
}
