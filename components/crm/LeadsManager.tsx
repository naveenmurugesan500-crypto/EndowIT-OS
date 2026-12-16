"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, Eye, Pencil, Plus, Trash2, Upload, UserCheck } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGE_LABELS, LEAD_STAGES, type LeadStageKey } from "@/modules/crm/constants";
import { archiveLeadAction, assignLeadAction, deleteLeadAction } from "@/modules/crm/leads/actions";
import type { LeadFormOptions, LeadRow } from "@/modules/crm/leads/queries";
import { LeadFormModal } from "./LeadFormModal";
import { LeadImportModal } from "./LeadImportModal";

interface LeadsManagerProps {
  leads: LeadRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  stageFilter: string;
  priorityFilter: string;
  sourceFilter: string;
  assignedToFilter: string;
  courseIdFilter: string;
  archivedFilter: "active" | "archived";
  options: LeadFormOptions;
  canCreate: boolean;
  canEdit: boolean;
  canEditAll: boolean;
  canAssign: boolean;
  canDelete: boolean;
  currentUserId: string;
}

export function LeadsManager({
  leads,
  totalCount,
  page,
  pageSize,
  search,
  stageFilter,
  priorityFilter,
  sourceFilter,
  assignedToFilter,
  courseIdFilter,
  archivedFilter,
  options,
  canCreate,
  canEdit,
  canEditAll,
  canAssign,
  canDelete,
  currentUserId,
}: LeadsManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [editingLead, setEditingLead] = React.useState<LeadRow | null>(null);
  const [assigningLead, setAssigningLead] = React.useState<LeadRow | null>(null);
  const [assignCounsellorId, setAssignCounsellorId] = React.useState("");
  const [assignReason, setAssignReason] = React.useState("");
  const [assignBusy, setAssignBusy] = React.useState(false);
  const [archiveTarget, setArchiveTarget] = React.useState<LeadRow | null>(null);
  const [archiveBusy, setArchiveBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<LeadRow | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);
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
      if (searchInput !== search) {
        updateParams({ search: searchInput || null, page: "1" });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, search, updateParams]);

  const handleExport = (format: "csv" | "xlsx") => {
    const params = new URLSearchParams();
    params.set("format", format);
    if (search) params.set("search", search);
    if (stageFilter !== "all") params.set("stage", stageFilter);
    if (priorityFilter !== "all") params.set("priority", priorityFilter);
    if (sourceFilter !== "all") params.set("source", sourceFilter);
    if (assignedToFilter !== "all") params.set("assignedTo", assignedToFilter);
    if (courseIdFilter !== "all") params.set("courseId", courseIdFilter);
    if (archivedFilter === "archived") params.set("archived", "archived");
    triggerDownload(`/api/exports/leads?${params.toString()}`);
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningLead) return;
    setAssignBusy(true);
    setFeedback(null);
    try {
      const res = await assignLeadAction({
        leadId: assigningLead.id,
        assignedTo: assignCounsellorId || null,
        reason: assignReason || undefined,
      });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setFeedback({
        type: "ok",
        message: `Updated assignment for ${assigningLead.lead_code}.`,
      });
      setAssigningLead(null);
      setAssignReason("");
      router.refresh();
    } finally {
      setAssignBusy(false);
    }
  };

  const handleArchiveConfirm = async () => {
    if (!archiveTarget) return;
    setArchiveBusy(true);
    setFeedback(null);
    try {
      const nextArchive = !archiveTarget.is_archived;
      const res = await archiveLeadAction({
        leadId: archiveTarget.id,
        archive: nextArchive,
      });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setFeedback({
        type: "ok",
        message: nextArchive
          ? `Archived lead ${archiveTarget.lead_code}.`
          : `Restored lead ${archiveTarget.lead_code}.`,
      });
      setArchiveTarget(null);
      router.refresh();
    } finally {
      setArchiveBusy(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setFeedback(null);
    try {
      const res = await deleteLeadAction({ leadId: deleteTarget.id });
      if (!res.ok) {
        setFeedback({ type: "err", message: res.error });
        return;
      }
      setFeedback({
        type: "ok",
        message: `Permanently deleted lead ${deleteTarget.lead_code}.`,
      });
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleteBusy(false);
    }
  };

  const columns: DataTableColumn<LeadRow>[] = [
    {
      key: "lead",
      header: "Lead",
      cell: (row) => (
        <div>
          <Link
            href={`/crm/leads/${row.id}`}
            className="font-medium text-blue-700 hover:underline"
          >
            {row.full_name}
          </Link>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span className="font-mono">{row.lead_code}</span>
            {row.city ? <span>· {row.city}</span> : null}
          </div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-mono text-slate-800">{row.phone_normalized ?? row.phone}</div>
          {row.email ? <div className="text-slate-500">{row.email}</div> : null}
        </div>
      ),
    },
    {
      key: "course",
      header: "Course & Value",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800">{row.course_title ?? "Not selected"}</div>
          <CurrencyText value={row.expected_value_inr} className="text-slate-500" />
        </div>
      ),
    },
    {
      key: "attribution",
      header: "Source / Campaign",
      cell: (row) => (
        <div className="text-xs">
          <Badge variant="default">{row.source_name ?? row.source}</Badge>
          {row.initial_campaign_name ? (
            <div className="mt-0.5 text-slate-500">{row.initial_campaign_name}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "counsellor",
      header: "Counsellor",
      cell: (row) => (
        <span className="text-xs text-slate-700">{row.assigned_to_name ?? "Unassigned"}</span>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      cell: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge
            status={row.stage}
            label={LEAD_STAGE_LABELS[row.stage as LeadStageKey] ?? row.stage}
          />
          <span className="text-[11px] uppercase tracking-wide text-slate-400">
            {row.priority}
          </span>
        </div>
      ),
    },
    {
      key: "created_at",
      header: "Created (IST)",
      cell: (row) => <DateTimeText value={row.created_at} className="text-xs text-slate-500" />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => {
        const ownsLead =
          row.assigned_to === currentUserId ||
          (row.assigned_to === null && row.created_by === currentUserId);
        const allowEdit = canEditAll || (canEdit && ownsLead);

        return (
          <div className="flex items-center justify-end gap-1">
            <Link
              href={`/crm/leads/${row.id}`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label={`View ${row.full_name}`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            {allowEdit ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                aria-label={`Edit ${row.full_name}`}
                onClick={() => setEditingLead(row)}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : null}
            {canAssign ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                aria-label={`Assign ${row.full_name}`}
                onClick={() => {
                  setAssigningLead(row);
                  setAssignCounsellorId(row.assigned_to ?? "");
                }}
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : null}
            {canDelete ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  aria-label={row.is_archived ? `Restore ${row.full_name}` : `Archive ${row.full_name}`}
                  onClick={() => setArchiveTarget(row)}
                >
                  {row.is_archived ? (
                    <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </Button>
                {row.is_archived && !row.converted_student_id ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                    aria-label={`Delete ${row.full_name}`}
                    onClick={() => setDeleteTarget(row)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        );
      },
    },
  ];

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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={archivedFilter === "active" ? "default" : "outline"}
            size="sm"
            onClick={() => updateParams({ archived: null, page: "1" })}
          >
            Active Leads
          </Button>
          <Button
            type="button"
            variant={archivedFilter === "archived" ? "default" : "outline"}
            size="sm"
            onClick={() => updateParams({ archived: "archived", page: "1" })}
          >
            Archived
          </Button>
        </div>

        {canCreate ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import CSV / Excel
            </Button>
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Lead
            </Button>
          </div>
        ) : null}
      </div>

      <DataTable
        caption="EndowIT Academy CRM leads directory"
        columns={columns}
        rows={leads}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search name, phone, email, or LD code..."
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filter by stage"
              value={stageFilter}
              onChange={(e) => updateParams({ stage: e.target.value, page: "1" })}
              className="w-40"
            >
              <option value="all">All Stages</option>
              {LEAD_STAGES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => updateParams({ priority: e.target.value, page: "1" })}
              className="w-32"
            >
              <option value="all">All Priorities</option>
              {LEAD_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) => updateParams({ source: e.target.value, page: "1" })}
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
              aria-label="Filter by course"
              value={courseIdFilter}
              onChange={(e) => updateParams({ courseId: e.target.value, page: "1" })}
              className="w-44"
            >
              <option value="all">All Courses</option>
              {options.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
            {canAssign ? (
              <Select
                aria-label="Filter by counsellor"
                value={assignedToFilter}
                onChange={(e) => updateParams({ assignedTo: e.target.value, page: "1" })}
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
          </div>
        }
        onExportCsv={() => handleExport("csv")}
        onExportXlsx={() => handleExport("xlsx")}
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
        emptyMessage="No leads match your current filters."
      />

      <LeadFormModal
        open={createOpen || Boolean(editingLead)}
        onClose={() => {
          setCreateOpen(false);
          setEditingLead(null);
        }}
        onSuccess={(msg) => {
          setFeedback({ type: "ok", message: msg });
          router.refresh();
        }}
        options={options}
        canAssign={canAssign}
        currentUserId={currentUserId}
        editingLead={editingLead}
      />

      <LeadImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(msg) => {
          setFeedback({ type: "ok", message: msg });
          router.refresh();
        }}
        options={options}
        canAssign={canAssign}
      />

      {/* Assign Counsellor Modal */}
      <ModalDialog
        open={Boolean(assigningLead)}
        onClose={() => setAssigningLead(null)}
        title="Assign Lead to Counsellor"
        description={
          assigningLead ? `${assigningLead.lead_code} · ${assigningLead.full_name}` : undefined
        }
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="assign-counsellor-select">Counsellor</Label>
            <Select
              id="assign-counsellor-select"
              value={assignCounsellorId}
              onChange={(e) => setAssignCounsellorId(e.target.value)}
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
            <Label htmlFor="assign-reason">Reason / Note (Optional)</Label>
            <Input
              id="assign-reason"
              value={assignReason}
              onChange={(e) => setAssignReason(e.target.value)}
              placeholder="e.g., Digital Marketing inquiry routing"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAssigningLead(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={assignBusy}>
              {assignBusy ? "Assigning..." : "Update Assignment"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={handleArchiveConfirm}
        title={archiveTarget?.is_archived ? "Restore Lead?" : "Archive Lead?"}
        message={
          archiveTarget?.is_archived
            ? `Restore ${archiveTarget.full_name} (${archiveTarget.lead_code}) back to active leads?`
            : `Archive ${archiveTarget?.full_name} (${archiveTarget?.lead_code})? Historical activity and attribution remain preserved.`
        }
        confirmLabel={archiveTarget?.is_archived ? "Restore" : "Archive"}
        destructive={!archiveTarget?.is_archived}
        loading={archiveBusy}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        title="Permanently Delete Lead?"
        message={`Permanently delete ${deleteTarget?.full_name} (${deleteTarget?.lead_code})? This action cannot be undone.`}
        confirmLabel="Delete Permanently"
        destructive
        loading={deleteBusy}
      />
    </div>
  );
}
