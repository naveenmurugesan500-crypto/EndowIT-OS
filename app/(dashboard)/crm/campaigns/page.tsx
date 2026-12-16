import { CampaignsManager } from "@/components/crm/CampaignsManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { syncMetaCampaignInsights } from "@/modules/crm/campaigns/meta-adapter";
import { listCampaignMetrics } from "@/modules/crm/campaigns/queries";
import { campaignFilterSchema } from "@/modules/crm/campaigns/schemas";

export default async function CrmCampaignsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["crm.campaigns.view", "crm.leads.view", "crm:read"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view marketing campaigns.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = campaignFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    platform: typeof rawParams.platform === "string" ? rawParams.platform : "all",
    status: typeof rawParams.status === "string" ? rawParams.status : "all",
  });

  const [data, metaStatus] = await Promise.all([
    listCampaignMetrics(parsed),
    syncMetaCampaignInsights(),
  ]);

  return (
    <div>
      <PageHeader
        title="Campaign Management"
        description="Track Meta Ads, Google Ads, Website, Organic, and Manual campaign ROI in INR."
      />

      <CampaignsManager
        rows={data.rows}
        totalCount={data.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        search={parsed.search}
        platformFilter={parsed.platform}
        statusFilter={parsed.status}
        totals={data.totals}
        canManage={hasAnyPermission(user, ["crm.campaigns.manage", "crm:campaigns_manage"])}
        metaConfigured={metaStatus.configured}
      />
    </div>
  );
}
