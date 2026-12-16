"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, Users, Workflow } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { MarketingNavTabs } from "@/components/marketing/MarketingNavTabs";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  retryAutomationExecutionAction,
  saveAssignmentRuleAction,
  saveAutomationRuleAction,
  toggleAutomationRuleAction,
} from "@/modules/marketing/actions";

interface AutomationClientProps {
  mode: "overview" | "rules" | "logs";
  assignmentRules: Array<Record<string, unknown>>;
  automationRules: Array<Record<string, unknown>>;
  executions: Array<Record<string, unknown>>;
  executionsTotalCount: number;
  page: number;
  pageSize: number;
  counsellors: Array<{ id: string; full_name: string; email: string; branch_id: string | null }>;
  courses: Array<{ id: string; title: string }>;
  branches: Array<{ id: string; name: string }>;
  canManage: boolean;
  canExecute: boolean;
  statusFilter?: string;
}

export function AutomationClient({
  mode,
  assignmentRules,
  automationRules,
  executions,
  executionsTotalCount,
  page,
  pageSize,
  counsellors,
  courses,
  branches,
  canManage,
  canExecute,
  statusFilter = "all",
}: AutomationClientProps) {
  const router = useRouter();
  const [feedback, setFeedback] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  // Assignment Rule modal state
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [assignName, setAssignName] = React.useState("");
  const [assignStrategy, setAssignStrategy] = React.useState("round_robin");
  const [assignBranchId, setAssignBranchId] = React.useState("");
  const [assignCourseId, setAssignCourseId] = React.useState("");
  const [assignTargets, setAssignTargets] = React.useState<string[]>([]);
  const [assignFallback, setAssignFallback] = React.useState("");
  const [assignPriority, setAssignPriority] = React.useState("100");

  // Automation Rule modal state
  const [ruleOpen, setRuleOpen] = React.useState(false);
  const [ruleName, setRuleName] = React.useState("");
  const [ruleDesc, setRuleDesc] = React.useState("");
  const [ruleTrigger, setRuleTrigger] = React.useState("lead.created");
  const [ruleStageCond, setRuleStageCond] = React.useState("");
  const [ruleAutoAssign, setRuleAutoAssign] = React.useState(true);
  const [ruleWaTpl, setRuleWaTpl] = React.useState("welcome_enquiry");
  const [ruleFollowupHrs, setRuleFollowupHrs] = React.useState("0");
  const [ruleDispatchN8n, setRuleDispatchN8n] = React.useState(true);

  const toggleTargetCounsellor = (uid: string) => {
    setAssignTargets((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleSaveAssignmentRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await saveAssignmentRuleAction({
      name: assignName,
      strategy: assignStrategy,
      branchId: assignBranchId || null,
      courseId: assignCourseId || null,
      targetUserIds: assignTargets,
      fallbackUserId: assignFallback || null,
      priority: Number(assignPriority),
      isActive: true,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setAssignOpen(false);
    setAssignName("");
    setAssignTargets([]);
    setFeedback({ ok: true, text: `Assignment rule "${assignName}" saved.` });
    router.refresh();
  };

  const handleSaveAutomationRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await saveAutomationRuleAction({
      name: ruleName,
      description: ruleDesc,
      triggerEvent: ruleTrigger,
      stageCondition: ruleStageCond,
      actionAutoAssign: ruleAutoAssign,
      actionWhatsappTemplate: ruleWaTpl,
      actionFollowupHours: Number(ruleFollowupHrs),
      actionDispatchN8n: ruleDispatchN8n,
      isActive: true,
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setRuleOpen(false);
    setRuleName("");
    setRuleDesc("");
    setFeedback({ ok: true, text: `Automation rule "${ruleName}" saved.` });
    router.refresh();
  };

  const handleToggleRule = async (id: string, currentActive: boolean) => {
    const res = await toggleAutomationRuleAction({ id, isActive: !currentActive });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    router.refresh();
  };

  const handleRetryExecution = async (execId: string) => {
    setBusy(true);
    const res = await retryAutomationExecutionAction(execId);
    setBusy(false);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error });
      return;
    }
    setFeedback({ ok: true, text: "Automation execution retried cleanly." });
    router.refresh();
  };

  const execColumns: DataTableColumn<Record<string, unknown>>[] = [
    {
      key: "rule_name",
      header: "Rule & Trigger",
      cell: (r) => (
        <div>
          <div className="font-semibold text-slate-900">{String(r.rule_name)}</div>
          <div className="font-mono text-[11px] text-slate-500">{String(r.trigger_event)}</div>
        </div>
      ),
    },
    {
      key: "lead_code",
      header: "CRM Lead",
      cell: (r) => (
        <div>
          <span className="font-medium text-slate-800">{String(r.lead_code)}</span>
          <div className="text-[11px] text-slate-500">{String(r.lead_name)}</div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge status={String(r.status)} />,
    },
    {
      key: "action_summary",
      header: "Execution Result",
      cell: (r) => (
        <div className="max-w-xs text-xs text-slate-700">
          <div>{String(r.action_summary ?? "—")}</div>
          {r.error_message ? (
            <div className="text-[11px] text-rose-600">{String(r.error_message)}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "executed_at",
      header: "Executed (IST)",
      cell: (r) => <DateTimeText value={String(r.executed_at)} mode="datetime" />,
    },
    {
      key: "actions",
      header: "Retry",
      align: "right",
      cell: (r) =>
        canExecute && (r.status === "failed" || r.status === "retrying") ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => handleRetryExecution(String(r.id))}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </Button>
        ) : (
          <span className="text-xs text-slate-400">#{Number(r.attempts ?? 1)}</span>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={
          mode === "rules"
            ? "Lead Assignment & Nurturing Rules"
            : mode === "logs"
              ? "Automation Execution Logs"
              : "Lead Nurturing & Assignment Engine"
        }
        description="Configurable automatic lead routing, WhatsApp/n8n triggers, SLA follow-ups & failure recovery."
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setAssignOpen(true)}>
                <Users className="h-4 w-4" />
                Add Assignment Rule
              </Button>
              <Button size="sm" onClick={() => setRuleOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Automation Rule
              </Button>
            </div>
          ) : undefined
        }
      />

      <MarketingNavTabs />

      {feedback ? (
        <div
          className={`mb-4 rounded-lg border px-4 py-3 text-xs font-medium ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {mode === "overview" ? (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-500">Assignment Rules</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{assignmentRules.length}</div>
              <Link href="/marketing/automation/rules" className="text-xs text-indigo-600 hover:underline">
                Manage routing strategies
              </Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-500">Nurturing Rules</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {automationRules.filter((r) => Boolean(r.is_active)).length} Active
              </div>
              <Link href="/marketing/automation/rules" className="text-xs text-indigo-600 hover:underline">
                Configure triggers &amp; actions
              </Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-slate-500">Execution History</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{executionsTotalCount} Runs</div>
              <Link href="/marketing/automation/logs" className="text-xs text-indigo-600 hover:underline">
                Inspect &amp; replay failures
              </Link>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {mode !== "logs" ? (
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Users className="h-4 w-4 text-indigo-600" />
                Lead Auto-Assignment Rules
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {assignmentRules.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No custom assignment rules yet. Default round-robin assigns active counsellors within matching branch.
                </p>
              ) : (
                assignmentRules.map((ar) => (
                  <div key={String(ar.id)} className="rounded-lg border border-slate-200 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">{String(ar.name)}</span>
                      <StatusBadge status={ar.is_active ? "active" : "inactive"} />
                    </div>
                    <div className="mt-1 text-slate-600">
                      Strategy: <span className="font-mono font-medium">{String(ar.strategy)}</span> · Priority:{" "}
                      {Number(ar.priority ?? 100)}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Workflow className="h-4 w-4 text-indigo-600" />
                Nurturing Automation Rules
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {automationRules.map((rule) => (
                <div key={String(rule.id)} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900">{String(rule.name)}</div>
                      <div className="font-mono text-[11px] text-indigo-600">
                        Trigger: {String(rule.trigger_event)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={rule.is_active ? "active" : "paused"} />
                      {canManage ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleToggleRule(String(rule.id), Boolean(rule.is_active))}
                        >
                          {rule.is_active ? "Pause" : "Enable"}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  {rule.description ? (
                    <p className="mt-1.5 text-slate-600">{String(rule.description)}</p>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {mode !== "rules" ? (
        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Execution Logs</h2>
            <div className="flex gap-1.5">
              {["all", "succeeded", "failed", "retrying"].map((st) => (
                <Button
                  key={st}
                  variant={statusFilter === st ? "default" : "outline"}
                  size="sm"
                  onClick={() => router.push(`/marketing/automation/logs?status=${st}`)}
                >
                  {st}
                </Button>
              ))}
            </div>
          </div>
          <DataTable
            caption="Automation Execution Logs"
            columns={execColumns}
            rows={executions}
            rowKey={(r) => String(r.id)}
            page={page}
            pageSize={pageSize}
            totalCount={executionsTotalCount}
            onPageChange={(next) => router.push(`/marketing/automation/logs?status=${statusFilter}&page=${next}`)}
            emptyMessage="No automation rule executions recorded yet."
          />
        </div>
      ) : null}

      {/* Assignment Rule Modal */}
      <ModalDialog
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="New Auto-Assignment Rule"
        description="Assign incoming leads without overwriting existing counsellor ownership."
      >
        <form onSubmit={handleSaveAssignmentRule} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Rule Name *</label>
            <Input required value={assignName} onChange={(e) => setAssignName(e.target.value)} placeholder="Chennai Full Stack Round Robin" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Strategy</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={assignStrategy}
                onChange={(e) => setAssignStrategy(e.target.value)}
              >
                <option value="round_robin">Round Robin</option>
                <option value="course_based">Course Based</option>
                <option value="branch_based">Branch Based</option>
                <option value="workload_based">Lowest Workload</option>
                <option value="manual">Manual Only</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Priority (lower = first)</label>
              <Input type="number" min="1" value={assignPriority} onChange={(e) => setAssignPriority(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Branch Scope</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={assignBranchId}
                onChange={(e) => setAssignBranchId(e.target.value)}
              >
                <option value="">Any Branch</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Course Scope</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={assignCourseId}
                onChange={(e) => setAssignCourseId(e.target.value)}
              >
                <option value="">Any Course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Eligible Active Counsellors</label>
            <div className="mt-1 max-h-32 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
              {counsellors.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={assignTargets.includes(c.id)}
                    onChange={() => toggleTargetCounsellor(c.id)}
                  />
                  <span>{c.full_name} ({c.email})</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Fallback Counsellor</label>
            <select
              className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
              value={assignFallback}
              onChange={(e) => setAssignFallback(e.target.value)}
            >
              <option value="">Auto Select Active Staff</option>
              {counsellors.map((c) => (
                <option key={c.id} value={c.id}>{c.full_name}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save Rule"}</Button>
          </div>
        </form>
      </ModalDialog>

      {/* Nurturing Automation Rule Modal */}
      <ModalDialog
        open={ruleOpen}
        onClose={() => setRuleOpen(false)}
        title="New Automation Rule"
        description="Executes configured actions when CRM lead events occur."
      >
        <form onSubmit={handleSaveAutomationRule} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Rule Name *</label>
            <Input required value={ruleName} onChange={(e) => setRuleName(e.target.value)} placeholder="Instant Meta Lead Welcome" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <Input value={ruleDesc} onChange={(e) => setRuleDesc(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Trigger Event</label>
              <select
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
                value={ruleTrigger}
                onChange={(e) => setRuleTrigger(e.target.value)}
              >
                <option value="lead.created">lead.created</option>
                <option value="lead.assigned">lead.assigned</option>
                <option value="lead.not_contacted">lead.not_contacted</option>
                <option value="lead.stage_changed">lead.stage_changed</option>
                <option value="lead.followup_due">lead.followup_due</option>
                <option value="lead.followup_overdue">lead.followup_overdue</option>
                <option value="student.converted">student.converted</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Stage Condition (Optional)</label>
              <Input value={ruleStageCond} onChange={(e) => setRuleStageCond(e.target.value)} placeholder="interested" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">WhatsApp Template (Optional)</label>
              <Input value={ruleWaTpl} onChange={(e) => setRuleWaTpl(e.target.value)} placeholder="welcome_enquiry" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Schedule Follow-up Delay (Hours)</label>
              <Input type="number" min="0" value={ruleFollowupHrs} onChange={(e) => setRuleFollowupHrs(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-col gap-2 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={ruleAutoAssign} onChange={(e) => setRuleAutoAssign(e.target.checked)} />
              Auto-assign counsellor via active routing rule
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={ruleDispatchN8n} onChange={(e) => setRuleDispatchN8n(e.target.checked)} />
              Dispatch HMAC-signed n8n webhook event
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setRuleOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save Rule"}</Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
