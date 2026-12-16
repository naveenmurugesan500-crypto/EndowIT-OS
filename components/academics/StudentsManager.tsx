"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ExternalLink, Eye, Pencil, Plus } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import type { BranchOption } from "@/modules/academics/branches/queries";
import { STUDENT_GENDERS, STUDENT_STATUSES } from "@/modules/academics/constants";
import { registerStudentAction, updateStudentAction } from "@/modules/academics/students/actions";
import type { StudentListRow } from "@/modules/academics/students/queries";
import {
  createStudentSchema,
  updateStudentSchema,
  type CreateStudentInput,
  type UpdateStudentInput,
} from "@/modules/academics/students/schemas";

interface StudentsManagerProps {
  rows: StudentListRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  statusFilter: string;
  branchFilter: string;
  branches: BranchOption[];
  canSelectAnyBranch: boolean;
  defaultBranchId: string | null;
  summary: {
    total: number;
    active: number;
    fromCrm: number;
    completed: number;
  };
  canManage: boolean;
  canExport: boolean;
}

export function StudentsManager({
  rows,
  totalCount,
  page,
  pageSize,
  search,
  statusFilter,
  branchFilter,
  branches,
  canSelectAnyBranch,
  defaultBranchId,
  summary,
  canManage,
  canExport,
}: StudentsManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<StudentListRow | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const form = useForm<CreateStudentInput & { studentId?: string }>({
    resolver: zodResolver(editing ? updateStudentSchema : createStudentSchema) as never,
    defaultValues: {
      fullName: "",
      phone: "",
      email: "",
      alternatePhone: "",
      dateOfBirth: "",
      gender: "",
      guardianName: "",
      guardianPhone: "",
      address: "",
      city: "",
      highestQualification: "",
      educationInstitution: "",
      passingYear: "",
      branchId: defaultBranchId ?? branches[0]?.id ?? "",
      status: "active",
      notes: "",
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
      fullName: "",
      phone: "",
      email: "",
      alternatePhone: "",
      dateOfBirth: "",
      gender: "",
      guardianName: "",
      guardianPhone: "",
      address: "",
      city: "",
      highestQualification: "",
      educationInstitution: "",
      passingYear: "",
      branchId: defaultBranchId ?? branches[0]?.id ?? "",
      status: "active",
      notes: "",
    });
    setModalOpen(true);
  };

  const openEditModal = (row: StudentListRow) => {
    setEditing(row);
    setServerError(null);
    form.reset({
      studentId: row.id,
      fullName: row.full_name,
      phone: row.phone,
      email: row.email ?? "",
      alternatePhone: row.alternate_phone ?? "",
      dateOfBirth: row.date_of_birth ?? "",
      gender: (row.gender as CreateStudentInput["gender"]) ?? "",
      guardianName: row.guardian_name ?? "",
      guardianPhone: row.guardian_phone ?? "",
      address: row.address ?? "",
      city: row.city ?? "",
      highestQualification: row.highest_qualification ?? "",
      educationInstitution: row.education_institution ?? "",
      passingYear: row.passing_year ?? "",
      branchId: row.branch_id ?? defaultBranchId ?? "",
      status: row.status,
      notes: row.notes ?? "",
    });
    setModalOpen(true);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const res = editing
      ? await updateStudentAction({ ...values, studentId: editing.id } as UpdateStudentInput)
      : await registerStudentAction(values);

    if (!res.ok) {
      setServerError(res.error);
      return;
    }

    setModalOpen(false);
    setEditing(null);
    setFeedback({
      type: "ok",
      message: editing
        ? "Student profile updated."
        : `Student registered (${"studentCode" in res.data ? res.data.studentCode : ""}).`,
    });
    router.refresh();
  });

  const handleExport = (format: "csv" | "xlsx") => {
    const params = new URLSearchParams();
    params.set("format", format);
    if (search) params.set("search", search);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (branchFilter !== "all") params.set("branchId", branchFilter);
    triggerDownload(`/api/exports/students?${params.toString()}`);
  };

  const columns: DataTableColumn<StudentListRow>[] = [
    {
      key: "student_code",
      header: "Student ID",
      cell: (row) => (
        <Link
          href={`/students/${row.id}`}
          className="font-mono text-xs font-semibold text-blue-600 hover:underline"
        >
          {row.student_code}
        </Link>
      ),
    },
    {
      key: "full_name",
      header: "Student",
      cell: (row) => (
        <div>
          <Link href={`/students/${row.id}`} className="font-semibold text-slate-900 hover:text-blue-600">
            {row.full_name}
          </Link>
          <p className="text-xs text-slate-500">
            {row.phone_normalized ?? row.phone}
            {row.email ? ` • ${row.email}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "branch",
      header: "Branch & City",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-800">{row.branch_name ?? "Unassigned"}</div>
          <div className="text-slate-500">{row.city ?? "—"}</div>
        </div>
      ),
    },
    {
      key: "qualification",
      header: "Qualification",
      cell: (row) => (
        <div className="text-xs text-slate-600">
          <div className="font-medium text-slate-800">{row.highest_qualification ?? "—"}</div>
          <div>{row.education_institution ?? ""}</div>
        </div>
      ),
    },
    {
      key: "lead",
      header: "CRM Origin",
      cell: (row) =>
        row.lead_id ? (
          <Link
            href={`/crm/leads/${row.lead_id}`}
            className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
          >
            {row.lead_code ?? "CRM Lead"}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </Link>
        ) : (
          <span className="text-xs text-slate-400">Direct Registration</span>
        ),
    },
    {
      key: "enrollments",
      header: "Active Courses",
      cell: (row) => <span className="font-medium text-slate-800">{row.active_enrollments_count}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "joined",
      header: "Joined",
      cell: (row) => <DateTimeText value={row.joined_at} className="text-xs text-slate-600" />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1">
          <Link
            href={`/students/${row.id}`}
            aria-label={`View profile for ${row.full_name}`}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Profile
          </Link>
          {canManage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Edit ${row.full_name}`}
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
            <CardTitle className="text-xs font-medium text-slate-500">Total Students</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-900">{summary.total}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Active Learners</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-700">{summary.active}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">CRM Conversions</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-blue-700">{summary.fromCrm}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Graduated</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-700">{summary.completed}</CardContent>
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
            aria-label="Filter by student status"
            value={statusFilter}
            onChange={(e) => pushQuery({ status: e.target.value, page: 1 })}
            className="w-40"
          >
            <option value="all">All Statuses</option>
            {STUDENT_STATUSES.map((s) => (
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
              className="w-48"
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
          <Button type="button" onClick={openCreateModal}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Register Student
          </Button>
        ) : null}
      </div>

      <DataTable
        caption="EndowIT Academy Students Directory"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search by Student ID, name, phone, email, city..."
        onExportCsv={canExport ? () => handleExport("csv") : undefined}
        onExportXlsx={canExport ? () => handleExport("xlsx") : undefined}
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No student profiles found for the current filters."
      />

      <ModalDialog
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditing(null);
        }}
        title={editing ? `Edit Student — ${editing.student_code}` : "Register New Student"}
        description="Student ID is generated automatically and contact numbers follow Indian mobile normalization."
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
              <Label htmlFor="stu-name">Full Name *</Label>
              <Input id="stu-name" placeholder="Ananya Sharma" {...form.register("fullName")} />
              {form.formState.errors.fullName ? (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.fullName.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="stu-phone">Mobile Number *</Label>
              <Input id="stu-phone" placeholder="+91 98765 43210" {...form.register("phone")} />
              {form.formState.errors.phone ? (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.phone.message}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="stu-email">Email</Label>
              <Input id="stu-email" type="email" placeholder="student@example.com" {...form.register("email")} />
              {form.formState.errors.email ? (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.email.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="stu-alt-phone">Alternate Phone</Label>
              <Input id="stu-alt-phone" placeholder="Optional" {...form.register("alternatePhone")} />
            </div>

            <div>
              <Label htmlFor="stu-city">City</Label>
              <Input id="stu-city" placeholder="Bengaluru" {...form.register("city")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="stu-dob">Date of Birth</Label>
              <Input id="stu-dob" type="date" {...form.register("dateOfBirth")} />
            </div>

            <div>
              <Label htmlFor="stu-gender">Gender</Label>
              <Select id="stu-gender" {...form.register("gender")}>
                <option value="">Not specified</option>
                {STUDENT_GENDERS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="stu-status">Status *</Label>
              <Select id="stu-status" {...form.register("status")}>
                {STUDENT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="stu-qual">Highest Qualification</Label>
              <Input id="stu-qual" placeholder="B.E / B.Tech / BBA" {...form.register("highestQualification")} />
            </div>
            <div>
              <Label htmlFor="stu-inst">College / Institution</Label>
              <Input id="stu-inst" placeholder="VTU / Bangalore Univ" {...form.register("educationInstitution")} />
            </div>
            <div>
              <Label htmlFor="stu-year">Passing Year</Label>
              <Input id="stu-year" type="number" min={1970} max={2040} placeholder="2025" {...form.register("passingYear")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="stu-guard">Guardian Name</Label>
              <Input id="stu-guard" placeholder="Optional" {...form.register("guardianName")} />
            </div>
            <div>
              <Label htmlFor="stu-guard-phone">Guardian Phone</Label>
              <Input id="stu-guard-phone" placeholder="Optional" {...form.register("guardianPhone")} />
            </div>
            <div>
              <Label htmlFor="stu-branch">Branch *</Label>
              <Select
                id="stu-branch"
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
          </div>

          <div>
            <Label htmlFor="stu-address">Address</Label>
            <Input id="stu-address" placeholder="Street / Area" {...form.register("address")} />
          </div>

          <div>
            <Label htmlFor="stu-notes">Academic Notes</Label>
            <Textarea id="stu-notes" rows={2} {...form.register("notes")} />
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
                  ? "Save Profile"
                  : "Register Student"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
