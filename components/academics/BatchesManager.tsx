"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus, Users } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BranchOption } from "@/modules/academics/branches/queries";
import { BATCH_STATUSES, DELIVERY_MODES } from "@/modules/academics/constants";
import type { CourseOption } from "@/modules/academics/courses/queries";
import { createBatchAction, updateBatchAction } from "@/modules/academics/batches/actions";
import type { BatchListRow, TrainerOption } from "@/modules/academics/batches/queries";
import {
  createBatchSchema,
  updateBatchSchema,
  type CreateBatchInput,
  type UpdateBatchInput,
} from "@/modules/academics/batches/schemas";

interface BatchesManagerProps {
  rows: BatchListRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  courseFilter: string;
  branchFilter: string;
  statusFilter: string;
  courses: CourseOption[];
  trainers: TrainerOption[];
  branches: BranchOption[];
  canSelectAnyBranch: boolean;
  defaultBranchId: string | null;
  summary: {
    total: number;
    ongoing: number;
    upcoming: number;
    seatsUsed: number;
    seatsTotal: number;
  };
  canManage: boolean;
}

export function BatchesManager({
  rows,
  totalCount,
  page,
  pageSize,
  search,
  courseFilter,
  branchFilter,
  statusFilter,
  courses,
  trainers,
  branches,
  canSelectAnyBranch,
  defaultBranchId,
  summary,
  canManage,
}: BatchesManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<BatchListRow | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const form = useForm<CreateBatchInput & { batchId?: string }>({
    resolver: zodResolver(editing ? updateBatchSchema : createBatchSchema) as never,
    defaultValues: {
      courseId: courses[0]?.id ?? "",
      name: "",
      trainerId: "",
      branchId: defaultBranchId ?? branches[0]?.id ?? "",
      startDate: getISTTodayISO(),
      endDate: "",
      scheduleSummary: "Mon–Fri • 10:00 AM – 12:00 PM IST",
      mode: "offline",
      capacity: 25,
      status: "upcoming",
    },
  });

  const pushQuery = React.useCallback(
    (updates: Record<string, string | number | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === undefined || v === "" || v === "all") {
          next.delete(k);
        } else {
          next.set(k, String(v));
        }
      }
      router.push(`${pathname}?${next.toString()}`);
    },
    [pathname, router, searchParams]
  );

  React.useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== search) {
        pushQuery({ search: searchInput, page: 1 });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, search, pushQuery]);

  const openCreateModal = () => {
    setEditing(null);
    setServerError(null);
    form.reset({
      courseId: courses[0]?.id ?? "",
      name: "",
      trainerId: "",
      branchId: defaultBranchId ?? branches[0]?.id ?? "",
      startDate: getISTTodayISO(),
      endDate: "",
      scheduleSummary: "Mon–Fri • 10:00 AM – 12:00 PM IST",
      mode: "offline",
      capacity: 25,
      status: "upcoming",
    });
    setModalOpen(true);
  };

  const openEditModal = (row: BatchListRow) => {
    setEditing(row);
    setServerError(null);
    form.reset({
      batchId: row.id,
      courseId: row.course_id,
      name: row.name,
      trainerId: row.trainer_id ?? "",
      branchId: row.branch_id ?? defaultBranchId ?? "",
      startDate: row.start_date,
      endDate: row.end_date ?? "",
      scheduleSummary: row.schedule_summary,
      mode: row.mode,
      capacity: row.capacity,
      status: row.status,
    });
    setModalOpen(true);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const res = editing
      ? await updateBatchAction({ ...values, batchId: editing.id } as UpdateBatchInput)
      : await createBatchAction(values);

    if (!res.ok) {
      setServerError(res.error);
      return;
    }

    setModalOpen(false);
    setEditing(null);
    setFeedback({
      type: "ok",
      message: editing
        ? "Batch updated."
        : `Batch created (${"code" in res.data ? res.data.code : ""}).`,
    });
    router.refresh();
  });

  const columns: DataTableColumn<BatchListRow>[] = [
    {
      key: "code",
      header: "Batch",
      cell: (row) => (
        <div>
          <Link
            href={`/batches/${row.id}`}
            className="font-mono text-xs font-semibold text-blue-600 hover:underline"
          >
            {row.code}
          </Link>
          <div className="font-semibold text-slate-900">{row.name}</div>
          <div className="text-xs text-slate-500">{row.schedule_summary}</div>
        </div>
      ),
    },
    {
      key: "course",
      header: "Course",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-900">{row.course_title ?? "—"}</div>
          <div className="font-mono text-slate-500">{row.course_code ?? ""}</div>
        </div>
      ),
    },
    {
      key: "trainer",
      header: "Trainer & Branch",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800">{row.trainer_name ?? "Unassigned"}</div>
          <div className="text-slate-500">{row.branch_name ?? "—"}</div>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Dates (IST)",
      cell: (row) => (
        <div className="text-xs text-slate-700">
          <DateTimeText value={row.start_date} />
          {row.end_date ? (
            <>
              {" → "}
              <DateTimeText value={row.end_date} />
            </>
          ) : null}
        </div>
      ),
    },
    {
      key: "capacity",
      header: "Seats",
      cell: (row) => {
        const pct = Math.min(100, Math.round((row.enrolled_count / Math.max(1, row.capacity)) * 100));
        return (
          <div className="w-28 text-xs">
            <div className="flex justify-between font-medium text-slate-800">
              <span>
                {row.enrolled_count} / {row.capacity}
              </span>
              <span>{pct}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={pct >= 100 ? "h-full bg-red-600" : "h-full bg-blue-600"}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <div className="flex flex-col gap-1">
          <StatusBadge status={row.status} />
          <StatusBadge status={row.mode} />
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Link
            href={`/batches/${row.id}`}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            Roster
          </Link>
          {canManage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Edit batch ${row.code}`}
              onClick={() => openEditModal(row)}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Total Batches</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-900">{summary.total}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Ongoing Batches</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-blue-700">{summary.ongoing}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Upcoming Batches</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-700">{summary.upcoming}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Active Seat Utilization</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-900">
            {summary.seatsUsed} / {summary.seatsTotal}
          </CardContent>
        </Card>
      </div>

      {feedback ? (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={
            feedback.type === "err"
              ? "rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          }
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter by course"
            value={courseFilter}
            onChange={(e) => pushQuery({ courseId: e.target.value, page: 1 })}
            className="w-48"
          >
            <option value="all">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by batch status"
            value={statusFilter}
            onChange={(e) => pushQuery({ status: e.target.value, page: 1 })}
            className="w-36"
          >
            <option value="all">All Statuses</option>
            {BATCH_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>

          {branches.length > 1 ? (
            <Select
              aria-label="Filter by branch"
              value={branchFilter}
              onChange={(e) => pushQuery({ branchId: e.target.value, page: 1 })}
              className="w-44"
            >
              <option value="all">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.name}
                </option>
              ))}
            </Select>
          ) : null}
        </div>

        {canManage ? (
          <Button type="button" onClick={openCreateModal} disabled={courses.length === 0}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Batch
          </Button>
        ) : null}
      </div>

      <DataTable
        caption="EndowIT Academy Batches"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search batch code, name, schedule..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No batches created yet."
      />

      <ModalDialog
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        title={editing ? `Edit Batch — ${editing.code}` : "Create Training Batch"}
        description="Batch codes (BCH-YYYY-XXXX) generate automatically with capacity enforcement."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={onSubmit} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="batch-course">Course *</Label>
              <Select id="batch-course" {...form.register("courseId")}>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="batch-name">Batch Name *</Label>
              <Input id="batch-name" placeholder="Morning Cohort — Jan" {...form.register("name")} />
              {form.formState.errors.name ? (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.name.message}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="batch-trainer">Assigned Trainer</Label>
              <Select id="batch-trainer" {...form.register("trainerId")}>
                <option value="">Unassigned</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="batch-branch">Branch *</Label>
              <Select
                id="batch-branch"
                disabled={!canSelectAnyBranch && branches.length <= 1}
                {...form.register("branchId")}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="batch-capacity">Max Capacity *</Label>
              <Input
                id="batch-capacity"
                type="number"
                min={1}
                {...form.register("capacity", { valueAsNumber: true })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <Label htmlFor="batch-start">Start Date *</Label>
              <Input id="batch-start" type="date" {...form.register("startDate")} />
            </div>
            <div>
              <Label htmlFor="batch-end">End Date</Label>
              <Input id="batch-end" type="date" {...form.register("endDate")} />
              {form.formState.errors.endDate ? (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.endDate.message}</p>
              ) : null}
            </div>
            <div>
              <Label htmlFor="batch-mode">Delivery Mode *</Label>
              <Select id="batch-mode" {...form.register("mode")}>
                {DELIVERY_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="batch-status">Status *</Label>
              <Select id="batch-status" {...form.register("status")}>
                {BATCH_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="batch-schedule">Schedule Summary *</Label>
            <Input
              id="batch-schedule"
              placeholder="Mon–Fri • 10:00 AM – 12:00 PM IST"
              {...form.register("scheduleSummary")}
            />
            {form.formState.errors.scheduleSummary ? (
              <p className="mt-1 text-xs text-red-600">
                {form.formState.errors.scheduleSummary.message}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting
                ? "Saving..."
                : editing
                  ? "Save Batch"
                  : "Create Batch"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
