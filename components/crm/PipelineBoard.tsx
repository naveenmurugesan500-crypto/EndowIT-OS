"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { GraduationCap, GripVertical, Search } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGES, type LeadStageKey } from "@/modules/crm/constants";
import type { LeadFormOptions } from "@/modules/crm/leads/queries";
import {
  convertLeadToStudentAction,
  transitionLeadStageAction,
} from "@/modules/crm/pipeline/actions";
import type { PipelineCardItem, PipelineColumnData } from "@/modules/crm/pipeline/queries";

interface PipelineBoardProps {
  columns: PipelineColumnData[];
  options: LeadFormOptions;
  filters: {
    search: string;
    priority: string;
    source: string;
    assignedTo: string;
    courseId: string;
  };
  canManage: boolean;
  canEditAll: boolean;
  canAssignFilter: boolean;
  canConvertStudent: boolean;
  currentUserId: string;
}

export function PipelineBoard({
  columns: initialColumns,
  options,
  filters,
  canManage,
  canEditAll,
  canAssignFilter,
  canConvertStudent,
  currentUserId,
}: PipelineBoardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [columns, addOptimisticMove] = React.useOptimistic(
    initialColumns,
    (
      state: PipelineColumnData[],
      action: { card: PipelineCardItem; toStage: LeadStageKey }
    ) =>
      state.map((col) => {
        if (col.key === action.card.stage) {
          const nextItems = col.items.filter((i) => i.id !== action.card.id);
          return {
            ...col,
            items: nextItems,
            totalValueInr: Math.max(col.totalValueInr - action.card.expected_value_inr, 0),
          };
        }
        if (col.key === action.toStage) {
          const moved: PipelineCardItem = { ...action.card, stage: action.toStage };
          return {
            ...col,
            items: [moved, ...col.items],
            totalValueInr: col.totalValueInr + action.card.expected_value_inr,
          };
        }
        return col;
      })
  );
  const [searchInput, setSearchInput] = React.useState(filters.search);
  const [draggingCard, setDraggingCard] = React.useState<PipelineCardItem | null>(null);
  const [busyLeadId, setBusyLeadId] = React.useState<string | null>(null);
  const [lostPrompt, setLostPrompt] = React.useState<{
    lead: PipelineCardItem;
    reason: string;
  } | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const updateParams = React.useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (!v || v === "all") params.delete(k);
        else params.set(k, v);
      }
      router.push(`${pathname}?${params.toString()}`);
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) {
        updateParams({ search: searchInput || null });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, updateParams]);

  const canMoveCard = (card: PipelineCardItem) => {
    if (!canManage) return false;
    if (canEditAll) return true;
    return (
      card.assigned_to === currentUserId ||
      (card.assigned_to === null && card.created_by === currentUserId)
    );
  };

  const applyMove = async (card: PipelineCardItem, toStage: LeadStageKey, reason?: string) => {
    if (card.stage === toStage) return;
    if (toStage === "lost" && reason === undefined) {
      setLostPrompt({ lead: card, reason: "" });
      return;
    }

    setBusyLeadId(card.id);
    setFeedback(null);
    React.startTransition(async () => {
      addOptimisticMove({ card, toStage });
      try {
        const res = await transitionLeadStageAction({
          leadId: card.id,
          toStage,
          reason: reason || undefined,
        });

        if (!res.ok) {
          setFeedback({ type: "err", message: res.error });
          return;
        }

        setFeedback({
          type: "ok",
          message: `Moved ${card.full_name} (${card.lead_code}) to ${
            LEAD_STAGES.find((s) => s.key === toStage)?.label ?? toStage
          }.`,
        });
        router.refresh();
      } finally {
        setBusyLeadId(null);
      }
    });
  };

  const handleConvert = async (card: PipelineCardItem) => {
    setBusyLeadId(card.id);
    setFeedback(null);
    try {
      const res = await convertLeadToStudentAction({ leadId: card.id });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setFeedback({
        type: "ok",
        message: res.data.alreadyExisted
          ? `${card.full_name} is already linked to Student ${res.data.studentCode}.`
          : `Converted ${card.full_name} to Student ${res.data.studentCode}.`,
      });
      router.refresh();
    } finally {
      setBusyLeadId(null);
    }
  };

  return (
    <div className="space-y-4">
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

      {/* Filter toolbar */}
      <search className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search pipeline leads"
            placeholder="Search name, mobile, or LD code..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          aria-label="Filter pipeline by priority"
          value={filters.priority}
          onChange={(e) => updateParams({ priority: e.target.value })}
          className="w-36"
        >
          <option value="all">All Priorities</option>
          {LEAD_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter pipeline by source"
          value={filters.source}
          onChange={(e) => updateParams({ source: e.target.value })}
          className="w-36"
        >
          <option value="all">All Sources</option>
          {LEAD_SOURCES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter pipeline by course"
          value={filters.courseId}
          onChange={(e) => updateParams({ courseId: e.target.value })}
          className="w-44"
        >
          <option value="all">All Courses</option>
          {options.courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </Select>
        {canAssignFilter ? (
          <Select
            aria-label="Filter pipeline by counsellor"
            value={filters.assignedTo}
            onChange={(e) => updateParams({ assignedTo: e.target.value })}
            className="w-44"
          >
            <option value="all">All Counsellors</option>
            <option value="unassigned">Unassigned</option>
            {options.counsellors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        ) : null}
      </search>

      {/* Horizontal Kanban Board */}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {columns.map((col) => (
          <section
            key={col.key}
            aria-label={`${col.label} stage`}
            onDragOver={(e) => {
              if (draggingCard && canMoveCard(draggingCard)) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (draggingCard && canMoveCard(draggingCard)) {
                void applyMove(draggingCard, col.key);
              }
              setDraggingCard(null);
            }}
            className="flex w-72 shrink-0 flex-col rounded-xl border border-slate-200 bg-slate-100/70"
          >
            <header className="flex items-center justify-between border-b border-slate-200 bg-white px-3.5 py-2.5 rounded-t-xl">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">{col.label}</h2>
                  <Badge variant="default">{col.items.length}</Badge>
                </div>
                <CurrencyText
                  value={col.totalValueInr}
                  decimals={false}
                  className="text-[11px] text-slate-500"
                />
              </div>
            </header>

            <div className="flex max-h-[65vh] flex-1 flex-col gap-2.5 overflow-y-auto p-2.5">
              {col.items.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">
                  Drop leads here
                </div>
              ) : (
                col.items.map((card) => {
                  const movable = canMoveCard(card);
                  const isBusy = busyLeadId === card.id;

                  return (
                    <article
                      key={card.id}
                      draggable={movable && !isBusy}
                      onDragStart={() => setDraggingCard(card)}
                      onDragEnd={() => setDraggingCard(null)}
                      className="rounded-lg border border-slate-200 bg-white p-3 shadow-xs transition-shadow hover:shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/crm/leads/${card.id}`}
                            className="block truncate text-sm font-semibold text-blue-700 hover:underline"
                          >
                            {card.full_name}
                          </Link>
                          <div className="font-mono text-[11px] text-slate-500">
                            {card.lead_code} · {card.phone_normalized ?? card.phone}
                          </div>
                        </div>
                        {movable ? (
                          <GripVertical
                            className="h-4 w-4 shrink-0 cursor-grab text-slate-400"
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>

                      <div className="mt-2 space-y-1 text-xs text-slate-600">
                        <div className="truncate">{card.course_title ?? "No course selected"}</div>
                        <div className="flex items-center justify-between gap-2">
                          <CurrencyText
                            value={card.expected_value_inr}
                            decimals={false}
                            className="font-medium text-slate-800"
                          />
                          <Badge
                            variant={
                              card.priority === "high"
                                ? "danger"
                                : card.priority === "medium"
                                  ? "warning"
                                  : "default"
                            }
                          >
                            {card.priority}
                          </Badge>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {card.assigned_to_name ?? "Unassigned"}
                        </div>
                      </div>

                      {movable ? (
                        <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-100 pt-2">
                          <Select
                            aria-label={`Change stage for ${card.full_name}`}
                            value={card.stage}
                            disabled={isBusy}
                            onChange={(e) =>
                              void applyMove(card, e.target.value as LeadStageKey)
                            }
                            className="h-8 text-xs"
                          >
                            {LEAD_STAGES.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.label}
                              </option>
                            ))}
                          </Select>

                          {canConvertStudent && !card.converted_student_id &&
                          (card.stage === "interested" || card.stage === "enrolled") ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => void handleConvert(card)}
                              title="Convert lead to Student"
                              aria-label={`Convert ${card.full_name} to Student`}
                              className="h-8 px-2"
                            >
                              <GraduationCap className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })
              )}
            </div>
          </section>
        ))}
      </div>

      {/* Lost Reason Modal */}
      <ModalDialog
        open={Boolean(lostPrompt)}
        onClose={() => setLostPrompt(null)}
        title="Mark Lead as Lost"
        description={
          lostPrompt ? `${lostPrompt.lead.lead_code} · ${lostPrompt.lead.full_name}` : undefined
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!lostPrompt) return;
            const { lead, reason } = lostPrompt;
            setLostPrompt(null);
            void applyMove(lead, "lost", reason);
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="lost-reason-input">Lost Reason</Label>
            <Input
              id="lost-reason-input"
              autoFocus
              required
              placeholder="e.g., Joined competitor, fee budget mismatch, timing issue..."
              value={lostPrompt?.reason ?? ""}
              onChange={(e) =>
                setLostPrompt((prev) => (prev ? { ...prev, reason: e.target.value } : null))
              }
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setLostPrompt(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive">
              Confirm Lost
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
