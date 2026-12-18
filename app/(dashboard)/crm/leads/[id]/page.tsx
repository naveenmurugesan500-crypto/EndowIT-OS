import { notFound } from "next/navigation";
import { LeadDetailView } from "@/components/crm/LeadDetailView";
import { AiLeadAssistant } from "@/components/crm/AiLeadAssistant";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { getLeadById, getLeadFormOptions } from "@/modules/crm/leads/queries";

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["crm.leads.view", "crm.leads.view_all", "crm:read", "crm:read_all"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view lead details.
        </CardContent>
      </Card>
    );
  }

  const { id } = await params;
  const [detail, options] = await Promise.all([getLeadById(id), getLeadFormOptions()]);
  if (!detail) {
    notFound();
  }

  const canEditAll = hasAnyPermission(user, ["crm.leads.edit_all", "crm:update_all"]);
  const ownsLead =
    detail.lead.assigned_to === user.id ||
    (detail.lead.assigned_to === null && detail.lead.created_by === user.id);
  const canEdit = canEditAll || (hasAnyPermission(user, ["crm.leads.edit", "crm:update"]) && ownsLead);

  return (
    <div className="space-y-6">
      <LeadDetailView
        lead={detail.lead}
        activities={detail.activities}
        stageHistory={detail.stageHistory}
        assignmentHistory={detail.assignmentHistory}
        followUps={detail.followUps}
        options={options}
        canEdit={canEdit}
        canAssign={hasAnyPermission(user, ["crm.leads.assign", "crm:update_all"])}
        currentUserId={user.id}
      />
      {hasAnyPermission(user, ["ai.assistant.use", "ai.settings.manage"]) && (
        <AiLeadAssistant
          leadId={detail.lead.id}
          leadName={detail.lead.full_name}
          courseName={
            options.courses.find((c) => c.id === detail.lead.interested_course_id)?.title
          }
          stage={detail.lead.stage}
        />
      )}
    </div>
  );
}
