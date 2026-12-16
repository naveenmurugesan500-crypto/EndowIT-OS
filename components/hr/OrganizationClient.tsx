"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  saveDepartmentAction,
  saveDesignationAction,
} from "@/modules/hr/employees/actions";
import type { DepartmentRow, DesignationRow } from "@/modules/hr/employees/queries";

interface OrganizationClientProps {
  departments: DepartmentRow[];
  designations: DesignationRow[];
  canManageOrg: boolean;
}

export function OrganizationClient({
  departments,
  designations,
  canManageOrg,
}: OrganizationClientProps) {
  const router = useRouter();
  const [deptOpen, setDeptOpen] = React.useState(false);
  const [desigOpen, setDesigOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [deptForm, setDeptForm] = React.useState({
    code: "",
    name: "",
    description: "",
  });

  const [desigForm, setDesigForm] = React.useState({
    code: "",
    title: "",
    departmentId: departments[0]?.id ?? "",
    levelGrade: "L2",
  });

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveDepartmentAction({ ...deptForm, isActive: true });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setDeptOpen(false);
    setDeptForm({ code: "", name: "", description: "" });
    setFeedback({ type: "ok", text: "Department saved successfully." });
    router.refresh();
  };

  const handleSaveDesignation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveDesignationAction({
      ...desigForm,
      departmentId: desigForm.departmentId || null,
      isActive: true,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setDesigOpen(false);
    setDesigForm({
      code: "",
      title: "",
      departmentId: departments[0]?.id ?? "",
      levelGrade: "L2",
    });
    setFeedback({ type: "ok", text: "Designation saved successfully." });
    router.refresh();
  };

  const deptColumns: DataTableColumn<DepartmentRow>[] = [
    {
      key: "code",
      header: "Code",
      cell: (row) => <span className="font-mono text-xs font-medium text-slate-700">{row.code}</span>,
    },
    {
      key: "name",
      header: "Department",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          {row.description && <p className="text-xs text-slate-500">{row.description}</p>}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.is_active ? "active" : "inactive"} />,
    },
  ];

  const desigColumns: DataTableColumn<DesignationRow>[] = [
    {
      key: "code",
      header: "Code",
      cell: (row) => <span className="font-mono text-xs font-medium text-slate-700">{row.code}</span>,
    },
    {
      key: "title",
      header: "Designation Title",
      cell: (row) => <span className="font-medium text-slate-900">{row.title}</span>,
    },
    {
      key: "department",
      header: "Department",
      cell: (row) => <span className="text-slate-700">{row.department_name ?? "General"}</span>,
    },
    {
      key: "grade",
      header: "Grade",
      cell: (row) => <span className="text-xs font-semibold text-slate-600">{row.level_grade ?? "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.is_active ? "active" : "inactive"} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization & Job Roles"
        description="Configure academy departments, staff designations, and hierarchy grades."
        actions={
          canManageOrg ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setDeptOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Add Department
              </Button>
              <Button type="button" onClick={() => setDesigOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Add Designation
              </Button>
            </div>
          ) : null
        }
      />

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          aria-live="polite"
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <DataTable
          caption="Academy departments"
          columns={deptColumns}
          rows={departments}
          rowKey={(r) => r.id}
          emptyMessage="No departments configured yet."
        />
        <DataTable
          caption="Staff designations"
          columns={desigColumns}
          rows={designations}
          rowKey={(r) => r.id}
          emptyMessage="No designations configured yet."
        />
      </div>

      <ModalDialog
        open={deptOpen}
        onClose={() => setDeptOpen(false)}
        title="Add Department"
        description="Define an operational department code and display name."
      >
        <form onSubmit={handleSaveDepartment} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="dept-code" className="text-sm font-medium text-slate-700">
              Department Code
            </label>
            <Input
              id="dept-code"
              required
              placeholder="e.g. digital_marketing"
              value={deptForm.code}
              onChange={(e) => setDeptForm((p) => ({ ...p, code: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="dept-name" className="text-sm font-medium text-slate-700">
              Department Name
            </label>
            <Input
              id="dept-name"
              required
              placeholder="e.g. Digital Marketing Faculty"
              value={deptForm.name}
              onChange={(e) => setDeptForm((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="dept-desc" className="text-sm font-medium text-slate-700">
              Description
            </label>
            <Input
              id="dept-desc"
              placeholder="Optional scope summary"
              value={deptForm.description}
              onChange={(e) => setDeptForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDeptOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Department"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={desigOpen}
        onClose={() => setDesigOpen(false)}
        title="Add Designation"
        description="Define a role title linked to an organizational department."
      >
        <form onSubmit={handleSaveDesignation} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="desig-code" className="text-sm font-medium text-slate-700">
                Code
              </label>
              <Input
                id="desig-code"
                required
                placeholder="e.g. SRTR"
                value={desigForm.code}
                onChange={(e) => setDesigForm((p) => ({ ...p, code: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="desig-grade" className="text-sm font-medium text-slate-700">
                Level Grade
              </label>
              <Input
                id="desig-grade"
                placeholder="e.g. L3"
                value={desigForm.levelGrade}
                onChange={(e) => setDesigForm((p) => ({ ...p, levelGrade: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="desig-title" className="text-sm font-medium text-slate-700">
              Designation Title
            </label>
            <Input
              id="desig-title"
              required
              placeholder="e.g. Senior Cloud Trainer"
              value={desigForm.title}
              onChange={(e) => setDesigForm((p) => ({ ...p, title: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="desig-dept" className="text-sm font-medium text-slate-700">
              Department
            </label>
            <select
              id="desig-dept"
              value={desigForm.departmentId}
              onChange={(e) => setDesigForm((p) => ({ ...p, departmentId: e.target.value }))}
              className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <option value="">General / Cross-functional</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDesigOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Designation"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
