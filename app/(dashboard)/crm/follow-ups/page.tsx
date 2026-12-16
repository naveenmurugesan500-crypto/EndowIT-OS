import { FollowUpsManager } from "@/components/crm/FollowUpsManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { listFollowUpsData } from "@/modules/crm/followups/queries";
import { followUpFilterSchema } from "@/modules/crm/followups/schemas";
import { getLeadFormOptions } from "@/modules/crm/leads/queries";

export default async function CrmFollowUpsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["crm.followups.view", "crm.leads.view", "crm:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view follow-ups.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = followUpFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    bucket: typeof rawParams.bucket === "string" ? rawParams.bucket : "today",
    assignedTo: typeof rawParams.assignedTo === "string" ? rawParams.assignedTo : "all",
    channel: typeof rawParams.channel === "string" ? rawParams.channel : "all",
  });

  const [data, options] = await Promise.all([
    listFollowUpsData(parsed),
    getLeadFormOptions(),
  ]);

  return (
    <div>
      <PageHeader
        title="Follow-up Management"
        description="Track Today's, Upcoming, Overdue, and Completed callbacks in Asia/Kolkata (IST)."
      />

      <FollowUpsManager
        rows={data.rows}
        totalCount={data.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        bucket={parsed.bucket}
        search={parsed.search}
        assignedToFilter={parsed.assignedTo}
        channelFilter={parsed.channel}
        bucketCounts={data.bucketCounts}
        counsellorStats={data.counsellorStats}
        leadChoices={data.leadChoices}
        counsellors={options.counsellors}
        canManage={hasAnyPermission(user, ["crm.followups.manage", "crm:create", "crm:update"])}
        canAssignAll={hasAnyPermission(user, ["crm.leads.assign", "crm.leads.view_all", "crm:read_all"])}
      />
    </div>
  );
}
