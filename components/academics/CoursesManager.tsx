"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  BookOpen,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  Power,
  Trash2,
} from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  COURSE_CATEGORIES,
  DELIVERY_MODES,
  getOptionLabel,
} from "@/modules/academics/constants";
import {
  createCourseAction,
  deleteCourseModuleAction,
  toggleCourseStatusAction,
  updateCourseAction,
  upsertCourseModuleAction,
} from "@/modules/academics/courses/actions";
import type { CourseListRow, CourseModuleRow } from "@/modules/academics/courses/queries";
import {
  createCourseSchema,
  updateCourseSchema,
  upsertCourseModuleSchema,
  type CreateCourseInput,
  type UpdateCourseInput,
  type UpsertCourseModuleInput,
} from "@/modules/academics/courses/schemas";

interface CoursesManagerProps {
  rows: CourseListRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  categoryFilter: string;
  deliveryModeFilter: string;
  statusFilter: string;
  summary: {
    total: number;
    active: number;
    totalModules: number;
  };
  canManage: boolean;
}

export function CoursesManager({
  rows,
  totalCount,
  page,
  pageSize,
  search,
  categoryFilter,
  deliveryModeFilter,
  statusFilter,
  summary,
  canManage,
}: CoursesManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [courseModalOpen, setCourseModalOpen] = React.useState(false);
  const [editingCourse, setEditingCourse] = React.useState<CourseListRow | null>(null);
  const [modulesModalCourseId, setModulesModalCourseId] = React.useState<string | null>(null);
  const [editingModule, setEditingModule] = React.useState<CourseModuleRow | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [moduleError, setModuleError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const selectedCourseForModules = React.useMemo(
    () => rows.find((c) => c.id === modulesModalCourseId) ?? null,
    [rows, modulesModalCourseId]
  );

  const courseForm = useForm<CreateCourseInput & { courseId?: string }>({
    resolver: zodResolver(editingCourse ? updateCourseSchema : createCourseSchema) as never,
    defaultValues: {
      code: "",
      title: "",
      category: "it_development",
      durationWeeks: 12,
      baseFeeInr: 25000,
      deliveryMode: "hybrid",
      description: "",
      syllabusSummary: "",
      syllabusUrl: "",
      isActive: true,
    },
  });

  const moduleForm = useForm<UpsertCourseModuleInput>({
    resolver: zodResolver(upsertCourseModuleSchema) as never,
    defaultValues: {
      courseId: "",
      moduleOrder: 1,
      title: "",
      description: "",
      durationHours: 6,
      isActive: true,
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

  const openCreateCourse = () => {
    setEditingCourse(null);
    setServerError(null);
    courseForm.reset({
      code: "",
      title: "",
      category: "it_development",
      durationWeeks: 12,
      baseFeeInr: 25000,
      deliveryMode: "hybrid",
      description: "",
      syllabusSummary: "",
      syllabusUrl: "",
      isActive: true,
    });
    setCourseModalOpen(true);
  };

  const openEditCourse = (course: CourseListRow) => {
    setEditingCourse(course);
    setServerError(null);
    courseForm.reset({
      courseId: course.id,
      code: course.code,
      title: course.title,
      category: course.category as CreateCourseInput["category"],
      durationWeeks: course.duration_weeks,
      baseFeeInr: Number(course.base_fee_inr),
      deliveryMode: course.delivery_mode,
      description: course.description ?? "",
      syllabusSummary: course.syllabus_summary ?? "",
      syllabusUrl: course.syllabus_url ?? "",
      isActive: course.is_active,
    });
    setCourseModalOpen(true);
  };

  const openModulesModal = (course: CourseListRow) => {
    setModulesModalCourseId(course.id);
    setEditingModule(null);
    setModuleError(null);
    const nextOrder =
      course.course_modules.length > 0
        ? Math.max(...course.course_modules.map((m) => m.module_order)) + 1
        : 1;
    moduleForm.reset({
      moduleId: null,
      courseId: course.id,
      moduleOrder: nextOrder,
      title: "",
      description: "",
      durationHours: 6,
      isActive: true,
    });
  };

  const handleEditModule = (mod: CourseModuleRow) => {
    setEditingModule(mod);
    setModuleError(null);
    moduleForm.reset({
      moduleId: mod.id,
      courseId: mod.course_id,
      moduleOrder: mod.module_order,
      title: mod.title,
      description: mod.description ?? "",
      durationHours: Number(mod.duration_hours),
      isActive: mod.is_active,
    });
  };

  const onSubmitCourse = courseForm.handleSubmit(async (values) => {
    setServerError(null);
    const res = editingCourse
      ? await updateCourseAction({ ...values, courseId: editingCourse.id } as UpdateCourseInput)
      : await createCourseAction(values);

    if (!res.ok) {
      setServerError(res.error);
      return;
    }

    setCourseModalOpen(false);
    setEditingCourse(null);
    setFeedback({
      type: "ok",
      message: editingCourse ? "Course updated successfully." : "Course created successfully.",
    });
    router.refresh();
  });

  const onSubmitModule = moduleForm.handleSubmit(async (values) => {
    setModuleError(null);
    const res = await upsertCourseModuleAction(values);
    if (!res.ok) {
      setModuleError(res.error);
      return;
    }

    setEditingModule(null);
    const currentCount = selectedCourseForModules?.course_modules.length ?? 0;
    moduleForm.reset({
      moduleId: null,
      courseId: values.courseId,
      moduleOrder: Number(values.moduleOrder) + 1 > currentCount + 1 ? Number(values.moduleOrder) + 1 : currentCount + 2,
      title: "",
      description: "",
      durationHours: 6,
      isActive: true,
    });
    setFeedback({
      type: "ok",
      message: editingModule ? "Module updated." : "Curriculum module added.",
    });
    router.refresh();
  });

  const handleToggleStatus = async (course: CourseListRow) => {
    setBusyId(course.id);
    setFeedback(null);
    const res = await toggleCourseStatusAction({
      courseId: course.id,
      isActive: !course.is_active,
    });
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }
    setFeedback({
      type: "ok",
      message: `${course.code} marked ${course.is_active ? "inactive" : "active"}.`,
    });
    router.refresh();
  };

  const handleDeleteModule = async (mod: CourseModuleRow) => {
    setBusyId(mod.id);
    setModuleError(null);
    const res = await deleteCourseModuleAction({ moduleId: mod.id, courseId: mod.course_id });
    setBusyId(null);
    if (!res.ok) {
      setModuleError(res.error);
      return;
    }
    router.refresh();
  };

  const columns: DataTableColumn<CourseListRow>[] = [
    {
      key: "code",
      header: "Course",
      cell: (row) => (
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700">
              {row.code}
            </span>
            <span className="font-semibold text-slate-900">{row.title}</span>
          </div>
          {row.description ? (
            <p className="mt-0.5 line-clamp-1 max-w-md text-xs text-slate-500">{row.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      cell: (row) => (
        <span className="text-slate-700">{getOptionLabel(COURSE_CATEGORIES, row.category)}</span>
      ),
    },
    {
      key: "mode",
      header: "Delivery",
      cell: (row) => <StatusBadge status={row.delivery_mode} />,
    },
    {
      key: "duration",
      header: "Duration & Modules",
      cell: (row) => (
        <div className="text-xs text-slate-600">
          <div className="font-medium text-slate-900">{row.duration_weeks} weeks</div>
          <div>{row.course_modules.length} module(s)</div>
        </div>
      ),
    },
    {
      key: "fee",
      header: "Course Fee",
      align: "right",
      cell: (row) => (
        <span className="font-semibold text-slate-900">
          <CurrencyText value={row.base_fee_inr} />
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.is_active ? "active" : "inactive"} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openModulesModal(row)}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Syllabus ({row.course_modules.length})
          </Button>
          {canManage ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Edit ${row.code}`}
                onClick={() => openEditCourse(row)}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busyId === row.id}
                aria-label={row.is_active ? `Deactivate ${row.code}` : `Activate ${row.code}`}
                onClick={() => handleToggleStatus(row)}
              >
                <Power className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Total Courses</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-slate-900">{summary.total}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Active Programs</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-emerald-700">{summary.active}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500">Syllabus Modules</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold text-blue-700">{summary.totalModules}</CardContent>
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
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => pushQuery({ category: e.target.value, page: 1 })}
            className="w-44"
          >
            <option value="all">All Categories</option>
            {COURSE_CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by delivery mode"
            value={deliveryModeFilter}
            onChange={(e) => pushQuery({ deliveryMode: e.target.value, page: 1 })}
            className="w-36"
          >
            <option value="all">All Modes</option>
            {DELIVERY_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => pushQuery({ status: e.target.value, page: 1 })}
            className="w-36"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </Select>
        </div>

        {canManage ? (
          <Button type="button" onClick={openCreateCourse}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Course
          </Button>
        ) : null}
      </div>

      <DataTable
        caption="EndowIT Academy Course Catalog"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search by course code or title..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => pushQuery({ page: nextPage })}
        emptyMessage="No courses match the current filters."
      />

      {/* Create / Edit Course Modal */}
      <ModalDialog
        open={courseModalOpen}
        onClose={() => {
          setCourseModalOpen(false);
          setEditingCourse(null);
        }}
        title={editingCourse ? `Edit Course — ${editingCourse.code}` : "Create New Course"}
        description="Configure program pricing in INR, duration, delivery mode, and syllabus summary."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={onSubmitCourse} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="course-code">Course Code *</Label>
              <Input
                id="course-code"
                placeholder="FSWD-101"
                {...courseForm.register("code")}
              />
              {courseForm.formState.errors.code ? (
                <p className="mt-1 text-xs text-red-600">{courseForm.formState.errors.code.message}</p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="course-category">Category *</Label>
              <Select id="course-category" {...courseForm.register("category")}>
                {COURSE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="course-title">Course Name *</Label>
            <Input
              id="course-title"
              placeholder="Full Stack Web Development with AI"
              {...courseForm.register("title")}
            />
            {courseForm.formState.errors.title ? (
              <p className="mt-1 text-xs text-red-600">{courseForm.formState.errors.title.message}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="course-duration">Duration (Weeks) *</Label>
              <Input
                id="course-duration"
                type="number"
                min={1}
                {...courseForm.register("durationWeeks", { valueAsNumber: true })}
              />
              {courseForm.formState.errors.durationWeeks ? (
                <p className="mt-1 text-xs text-red-600">
                  {courseForm.formState.errors.durationWeeks.message}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="course-fee">Course Fee (₹ INR) *</Label>
              <Input
                id="course-fee"
                type="number"
                min={0}
                step="0.01"
                {...courseForm.register("baseFeeInr", { valueAsNumber: true })}
              />
              {courseForm.formState.errors.baseFeeInr ? (
                <p className="mt-1 text-xs text-red-600">
                  {courseForm.formState.errors.baseFeeInr.message}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="course-mode">Delivery Mode *</Label>
              <Select id="course-mode" {...courseForm.register("deliveryMode")}>
                {DELIVERY_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="course-description">Program Overview</Label>
            <Textarea
              id="course-description"
              rows={2}
              placeholder="Target audience, tools covered, and career outcomes..."
              {...courseForm.register("description")}
            />
          </div>

          <div>
            <Label htmlFor="course-syllabus-summary">Course Syllabus Summary</Label>
            <Textarea
              id="course-syllabus-summary"
              rows={3}
              placeholder="Module highlights, capstone deliverables, and certification track..."
              {...courseForm.register("syllabusSummary")}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="course-syllabus-url">External Syllabus Link (Optional)</Label>
              <Input
                id="course-syllabus-url"
                type="url"
                placeholder="https://endowit.academy/syllabus/..."
                {...courseForm.register("syllabusUrl")}
              />
              {courseForm.formState.errors.syllabusUrl ? (
                <p className="mt-1 text-xs text-red-600">
                  {courseForm.formState.errors.syllabusUrl.message}
                </p>
              ) : null}
            </div>

            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  {...courseForm.register("isActive")}
                />
                Course is Active for Enrollments
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCourseModalOpen(false);
                setEditingCourse(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={courseForm.formState.isSubmitting}>
              {courseForm.formState.isSubmitting
                ? "Saving..."
                : editingCourse
                  ? "Save Changes"
                  : "Create Course"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Course Syllabus & Modules Modal */}
      <ModalDialog
        open={Boolean(selectedCourseForModules)}
        onClose={() => {
          setModulesModalCourseId(null);
          setEditingModule(null);
        }}
        title={
          selectedCourseForModules
            ? `${selectedCourseForModules.code} — Curriculum Modules`
            : "Curriculum Modules"
        }
        description={selectedCourseForModules?.title}
        maxWidthClass="max-w-2xl"
      >
        {selectedCourseForModules ? (
          <div className="space-y-4">
            {selectedCourseForModules.syllabus_summary || selectedCourseForModules.syllabus_url ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <div className="flex items-center justify-between gap-2 font-medium text-slate-900">
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    Syllabus Overview
                  </span>
                  {selectedCourseForModules.syllabus_url ? (
                    <a
                      href={selectedCourseForModules.syllabus_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                    >
                      Open Brochure <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
                {selectedCourseForModules.syllabus_summary ? (
                  <p className="mt-1 whitespace-pre-line text-xs text-slate-600">
                    {selectedCourseForModules.syllabus_summary}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {selectedCourseForModules.course_modules.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">
                  No curriculum modules configured yet.
                </p>
              ) : (
                selectedCourseForModules.course_modules.map((mod) => (
                  <div
                    key={mod.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-blue-700">
                          Module {mod.module_order}
                        </span>
                        <span className="font-medium text-slate-900">{mod.title}</span>
                        <span className="text-xs text-slate-500">({mod.duration_hours}h)</span>
                        {!mod.is_active ? <StatusBadge status="inactive" /> : null}
                      </div>
                      {mod.description ? (
                        <p className="mt-1 text-xs text-slate-600">{mod.description}</p>
                      ) : null}
                    </div>
                    {canManage ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Edit module ${mod.module_order}`}
                          onClick={() => handleEditModule(mod)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyId === mod.id}
                          aria-label={`Delete module ${mod.module_order}`}
                          onClick={() => handleDeleteModule(mod)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>

            {canManage ? (
              <form
                onSubmit={onSubmitModule}
                className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {editingModule ? `Update Module #${editingModule.module_order}` : "Add Curriculum Module"}
                </p>
                {moduleError ? (
                  <div role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
                    {moduleError}
                  </div>
                ) : null}
                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <Label htmlFor="mod-order">Order *</Label>
                    <Input
                      id="mod-order"
                      type="number"
                      min={1}
                      {...moduleForm.register("moduleOrder", { valueAsNumber: true })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="mod-title">Module Title *</Label>
                    <Input
                      id="mod-title"
                      placeholder="React & Next.js App Router"
                      {...moduleForm.register("title")}
                    />
                  </div>
                  <div>
                    <Label htmlFor="mod-hours">Hours *</Label>
                    <Input
                      id="mod-hours"
                      type="number"
                      step="0.5"
                      min={0.5}
                      {...moduleForm.register("durationHours", { valueAsNumber: true })}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="mod-desc">Topics Covered</Label>
                  <Input
                    id="mod-desc"
                    placeholder="Key concepts, exercises, and mini-project"
                    {...moduleForm.register("description")}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      {...moduleForm.register("isActive")}
                    />
                    Active Module
                  </label>
                  <div className="flex gap-2">
                    {editingModule ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openModulesModal(selectedCourseForModules)}
                      >
                        Cancel Edit
                      </Button>
                    ) : null}
                    <Button type="submit" size="sm" disabled={moduleForm.formState.isSubmitting}>
                      {editingModule ? "Save Module" : "Add Module"}
                    </Button>
                  </div>
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
