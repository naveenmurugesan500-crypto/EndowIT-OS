"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, MessageSquarePlus, Pencil, PhoneCall, UserCheck } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { LEAD_STAGE_LABELS, type LeadStageKey } from "@/modules/crm/constants";
import { addLeadActivityAction, assignLeadAction } from "@/modules/crm/leads/actions";
import type {
  LeadActivityItem,
  LeadAssignmentHistoryItem,
  LeadFollowUpItem,
  LeadFormOptions,
  LeadRow,
  LeadStageHistoryItem,
} from "@/modules/crm/leads/queries";
import { LeadFormModal } from "./LeadFormModal";

interface LeadDetailViewProps {
  lead: LeadRow;
  activities: LeadActivityItem[];
  stageHistory: LeadStageHistoryItem[];
  assignmentHistory: LeadAssignmentHistoryItem[];
  followUps: LeadFollowUpItem[];
  options: LeadFormOptions;
  canEdit: boolean;
  canAssign: boolean;
  currentUserId: string;
}

export function LeadDetailView({
  lead,
  activities,
  stageHistory,
  assignmentHistory,
  followUps,
  options,
  canEdit,
  canAssign,
  currentUserId,
}: LeadDetailViewProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = React.useState(false);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [assigneeId, setAssigneeId] = React.useState(lead.assigned_to ?? "");
  const [assignReason, setAssignReason] = React.useState("");
  const [assignBusy, setAssignBusy] = React.useState(false);

  const [activityType, setActivityType] = React.useState<"note" | "call">("call");
  const [summary, setSummary] = React.useState("");
  const [activityBusy, setActivityBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const handleLogActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (summary.trim().length < 2) return;
    setActivityBusy(true);
    setFeedback(null);
    try {
      const res = await addLeadActivityAction({
        leadId: lead.id,
        activityType,
        summary,
      });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setSummary("");
      setFeedback({ type: "ok", message: "Logged activity on lead timeline." });
      router.refresh();
    } finally {
      setActivityBusy(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignBusy(true);
    setFeedback(null);
    try {
      const res = await assignLeadAction({
        leadId: lead.id,
        assignedTo: assigneeId || null,
        reason: assignReason || undefined,
      });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setAssignOpen(false);
      setAssignReason("");
      setFeedback({ type: "ok", message: "Updated counsellor assignment." });
      router.refresh();
    } finally {
      setAssignBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/crm"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Leads
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <Button type="button" variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit Lead
            </Button>
          ) : null}
          {canAssign ? (
            <Button type="button" onClick={() => setAssignOpen(true)}>
              <UserCheck className="h-4 w-4" aria-hidden="true" />
              Assign Counsellor
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={
            feedback.type === "err"
              ? "rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          }
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left column: Profile & Attribution */}
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-xs text-slate-500">{lead.lead_code}</div>
                  <CardTitle className="mt-1 text-lg">{lead.full_name}</CardTitle>
                </div>
                <StatusBadge
                  status={lead.stage}
                  label={LEAD_STAGE_LABELS[lead.stage as LeadStageKey] ?? lead.stage}
                />
              </div>
              <CardDescription>
                Created <DateTimeText value={lead.created_at} mode="datetime" />
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <span className="text-slate-500">Mobile</span>
                <span className="font-mono text-slate-900">{lead.phone_normalized ?? lead.phone}</span>

                <span className="text-slate-500">Email</span>
                <span className="truncate text-slate-900">{lead.email ?? "—"}</span>

                <span className="text-slate-500">City</span>
                <span className="text-slate-900">{lead.city ?? "—"}</span>

                <span className="text-slate-500">Course</span>
                <span className="font-medium text-slate-900">{lead.course_title ?? "—"}</span>

                <span className="text-slate-500">Expected Fee</span>
                <CurrencyText value={lead.expected_value_inr} className="text-slate-900" />

                <span className="text-slate-500">Priority</span>
                <span className="capitalize text-slate-900">{lead.priority}</span>

                <span className="text-slate-500">Counsellor</span>
                <span className="font-medium text-slate-900">
                  {lead.assigned_to_name ?? "Unassigned"}
                </span>
              </div>

              {lead.notes ? (
                <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <div className="mb-1 font-semibold text-slate-500">Notes</div>
                  {lead.notes}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Campaign Attribution</CardTitle>
              <CardDescription>Original source and campaign are preserved permanently</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 text-xs">
              <span className="text-slate-500">Original Source</span>
              <span className="font-medium text-slate-900">
                {lead.initial_source_name ?? lead.source_name ?? lead.source}
              </span>

              <span className="text-slate-500">Original Campaign</span>
              <span className="font-medium text-slate-900">
                {lead.initial_campaign_name ?? "Direct / None"}
              </span>

              <span className="text-slate-500">Current Campaign</span>
              <span className="text-slate-900">{lead.campaign_name ?? "Direct / None"}</span>

              <span className="text-slate-500">Ad Set</span>
              <span className="text-slate-900">{lead.adset_name ?? "—"}</span>

              <span className="text-slate-500">Ad Name</span>
              <span className="text-slate-900">{lead.ad_name ?? "—"}</span>
            </CardContent>
          </Card>
        </div>

        {/* Right 2 columns: Logger, Activity Timeline, Stage & Assignment History */}
        <div className="space-y-4 lg:col-span-2">
          {canEdit ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquarePlus className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  Log Call or Note
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleLogActivity} className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <Select
                      aria-label="Activity type"
                      value={activityType}
                      onChange={(e) => setActivityType(e.target.value as "note" | "call")}
                      className="w-40"
                    >
                      <option value="call">Call Log</option>
                      <option value="note">Internal Note</option>
                    </Select>
                    <span className="text-xs text-slate-500">
                      Recorded with your user profile and IST timestamp.
                    </span>
                  </div>
                  <Textarea
                    aria-label="Activity summary"
                    placeholder="Summarize the call outcome or counselling discussion..."
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    required
                  />
                  <div className="flex justify-end">
                    <Button type="submit" disabled={activityBusy || summary.trim().length < 2}>
                      {activityBusy ? "Saving..." : "Log Activity"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Activity Timeline ({activities.length})</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-slate-100 p-0">
              {activities.length === 0 ? (
                <p className="p-5 text-sm text-slate-500">No activities recorded yet.</p>
              ) : (
                activities.map((act) => (
                  <div key={act.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                    <div>
                      <div className="font-medium text-slate-900">{act.summary}</div>
                      <div className="text-xs text-slate-500">
                        {act.actor_name} · <DateTimeText value={act.created_at} mode="datetime" />
                      </div>
                    </div>
                    <Badge variant="default">{act.activity_type}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Stage History</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {stageHistory.length === 0 ? (
                  <p className="text-slate-500">No stage transitions yet.</p>
                ) : (
                  stageHistory.map((item) => (
                    <div key={item.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                      <div className="font-medium text-slate-900">
                        {item.from_stage
                          ? `${LEAD_STAGE_LABELS[item.from_stage as LeadStageKey] ?? item.from_stage} → `
                          : ""}
                        {LEAD_STAGE_LABELS[item.to_stage as LeadStageKey] ?? item.to_stage}
                      </div>
                      <div className="text-slate-500">
                        {item.changed_by_name} · <DateTimeText value={item.created_at} mode="datetime" />
                      </div>
                      {item.reason ? <div className="mt-1 text-slate-600">{item.reason}</div> : null}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PhoneCall className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  Follow-ups &amp; Assignment History
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {followUps.map((f) => (
                  <div key={f.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 capitalize">{f.channel}</span>
                      <StatusBadge status={f.status} />
                    </div>
                    <div className="mt-1 text-slate-600">
                      <DateTimeText value={f.scheduled_at} mode="datetime" /> · {f.assigned_to_name}
                    </div>
                    {f.notes ? <div className="mt-1 text-slate-500">{f.notes}</div> : null}
                  </div>
                ))}

                {assignmentHistory.map((h) => (
                  <div key={h.id} className="rounded-lg border border-slate-100 p-2.5">
                    <div className="font-medium text-slate-800">
                      Assigned: {h.from_name} → {h.to_name}
                    </div>
                    <div className="text-slate-500">
                      By {h.assigned_by_name} · <DateTimeText value={h.created_at} mode="datetime" />
                    </div>
                  </div>
                ))}

                {followUps.length === 0 && assignmentHistory.length === 0 ? (
                  <p className="text-slate-500">No follow-ups or reassignments yet.</p>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      <LeadFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSuccess={(msg) => {
          setFeedback({ type: "ok", message: msg });
          router.refresh();
        }}
        options={options}
        canAssign={canAssign}
        currentUserId={currentUserId}
        editingLead={lead}
      />

      <ModalDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign Lead"
        description={`${lead.lead_code} · ${lead.full_name}`}
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="detail-assign-select">Counsellor</Label>
            <Select
              id="detail-assign-select"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
            >
              <option value="">Unassigned</option>
              {options.counsellors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.role_name})
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="detail-assign-reason">Reason (Optional)</Label>
            <Input
              id="detail-assign-reason"
              value={assignReason}
              onChange={(e) => setAssignReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={assignBusy}>
              {assignBusy ? "Updating..." : "Save Assignment"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
