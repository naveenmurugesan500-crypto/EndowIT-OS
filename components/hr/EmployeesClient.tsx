"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import { getISTTodayISO } from "@/lib/utils/date";
import { createEmployeeAction } from "@/modules/hr/employees/actions";
import type {
  DepartmentRow,
  DesignationRow,
  EmployeeListRow,
  LinkableProfileOption,
  WorkShiftRow,
} from "@/modules/hr/employees/queries";
import type { BranchOption } from "@/modules/academics/branches/queries";

interface EmployeesClientProps {
  employees: EmployeeListRow[];
  branches: BranchOption[];
  departments: DepartmentRow[];
  designations: DesignationRow[];
  shifts: WorkShiftRow[];
  linkableProfiles: LinkableProfileOption[];
  canManageEmployees: boolean;
  canExport: boolean;
}

export function EmployeesClient({
  employees,
  branches,
  departments,
  designations,
  shifts,
  linkableProfiles,
  canManageEmployees,
  canExport,
}: EmployeesClientProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [branchFilter, setBranchFilter] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = React.useState({
    branchId: branches[0]?.id ?? "",
    profileId: "",
    fullName: "",
    email: "",
    personalEmail: "",
    phone: "",
    departmentId: departments[0]?.id ?? "",
    designationId: designations[0]?.id ?? "",
    shiftId: shifts[0]?.id ?? "",
    joiningDate: getISTTodayISO(),
    employmentType: "full_time" as "full_time" | "part_time" | "contract",
    status: "active" as "active" | "probation" | "on_leave" | "resigned" | "terminated",
    baseSalaryInr: "30000",
    city: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    emergencyContactRelation: "",
    panNumber: "",
    aadhaarNumber: "",
    bankName: "",
    bankAccountNumber: "",
    ifscCode: "",
  });

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (branchFilter && emp.branch_id !== branchFilter) return false;
      if (statusFilter && emp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        emp.full_name.toLowerCase().includes(q) ||
        emp.employee_code.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q) ||
        (emp.email ?? "").toLowerCase().includes(q)
      );
    });
  }, [employees, branchFilter, statusFilter, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await createEmployeeAction({
      ...form,
      profileId: form.profileId || null,
      baseSalaryInr: Number(form.baseSalaryInr || 0),
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setCreateOpen(false);
    setFeedback({ type: "ok", text: `Registered employee ${res.data.employeeCode}.` });
    setForm((prev) => ({
      ...prev,
      profileId: "",
      fullName: "",
      email: "",
      personalEmail: "",
      phone: "",
      city: "",
      emergencyContactName: "",
      emergencyContactPhone: "",
      emergencyContactRelation: "",
      panNumber: "",
      aadhaarNumber: "",
      bankName: "",
      bankAccountNumber: "",
      ifscCode: "",
    }));
    router.refresh();
  };

  const columns: DataTableColumn<EmployeeListRow>[] = [
    {
      key: "code",
      header: "Employee",
      cell: (row) => (
        <div>
          <Link href={`/hr/employees/${row.id}`} className="font-semibold text-slate-900 hover:underline">
            {row.full_name}
          </Link>
          <p className="font-mono text-xs text-slate-500">{row.employee_code}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Department & Role",
      cell: (row) => (
        <div>
          <p className="text-sm font-medium text-slate-800">{row.designation}</p>
          <p className="text-xs text-slate-500">{row.department_name ?? row.department}</p>
        </div>
      ),
    },
    {
      key: "branch",
      header: "Branch & Shift",
      cell: (row) => (
        <div>
          <p className="text-sm text-slate-800">{row.branch_name ?? "—"}</p>
          <p className="text-xs text-slate-500">{row.shift_name ?? "General"}</p>
        </div>
      ),
    },
    {
      key: "joined",
      header: "Joined (IST)",
      cell: (row) => <DateTimeText value={row.joining_date} mode="date" />,
    },
    {
      key: "salary",
      header: "Base Salary",
      align: "right",
      cell: (row) =>
        row.base_salary_inr === null ? (
          <span className="text-xs text-slate-400">Restricted</span>
        ) : (
          <CurrencyText value={row.base_salary_inr} />
        ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Profile",
      align: "right",
      cell: (row) => (
        <Link
          href={`/hr/employees/${row.id}`}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          View
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Directory"
        description="Manage branch staff profiles, reporting structure, onboarding, and sensitive payroll metadata."
        actions={
          canManageEmployees ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Register Employee
            </Button>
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

      <DataTable
        caption="Academy staff directory"
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search employee name, code, or role..."
        onExportCsv={
          canExport ? () => triggerDownload("/api/exports/employees?format=csv") : undefined
        }
        onExportXlsx={
          canExport ? () => triggerDownload("/api/exports/employees?format=xlsx") : undefined
        }
        filterSlot={
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm"
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="probation">Probation</option>
              <option value="on_leave">On Leave</option>
              <option value="resigned">Resigned</option>
              <option value="terminated">Terminated</option>
            </select>
          </div>
        }
      />

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register Employee"
        description="Creates an HR employee record with auto-generated EMP code and annual leave quotas."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="emp-branch" className="text-sm font-medium text-slate-700">
                Branch
              </label>
              <select
                id="emp-branch"
                required
                value={form.branchId}
                onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-profile" className="text-sm font-medium text-slate-700">
                Link User Login (Optional)
              </label>
              <select
                id="emp-profile"
                value={form.profileId}
                onChange={(e) => {
                  const prof = linkableProfiles.find((lp) => lp.id === e.target.value);
                  setForm((p) => ({
                    ...p,
                    profileId: e.target.value,
                    fullName: prof && !p.fullName ? prof.full_name : p.fullName,
                    email: prof && !p.email ? prof.email : p.email,
                  }));
                }}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Standalone HR Profile</option>
                {linkableProfiles.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.email})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="emp-name" className="text-sm font-medium text-slate-700">
                Full Name
              </label>
              <Input
                id="emp-name"
                required
                placeholder="e.g. Ananya Iyer"
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-phone" className="text-sm font-medium text-slate-700">
                Phone Number
              </label>
              <Input
                id="emp-phone"
                required
                placeholder="9876543210"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-email" className="text-sm font-medium text-slate-700">
                Work Email
              </label>
              <Input
                id="emp-email"
                type="email"
                placeholder="ananya@endowit.in"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-3">
              <label htmlFor="emp-personal-email" className="text-sm font-medium text-slate-700">
                Personal Email (Used for Monthly Payslip PDF Delivery)
              </label>
              <Input
                id="emp-personal-email"
                type="email"
                placeholder="ananya.personal@gmail.com"
                value={form.personalEmail}
                onChange={(e) => setForm((p) => ({ ...p, personalEmail: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="emp-dept" className="text-sm font-medium text-slate-700">
                Department
              </label>
              <select
                id="emp-dept"
                required
                value={form.departmentId}
                onChange={(e) => setForm((p) => ({ ...p, departmentId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-desig" className="text-sm font-medium text-slate-700">
                Designation
              </label>
              <select
                id="emp-desig"
                required
                value={form.designationId}
                onChange={(e) => setForm((p) => ({ ...p, designationId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {designations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-shift" className="text-sm font-medium text-slate-700">
                Assigned Shift
              </label>
              <select
                id="emp-shift"
                required
                value={form.shiftId}
                onChange={(e) => setForm((p) => ({ ...p, shiftId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="emp-join" className="text-sm font-medium text-slate-700">
                Joining Date (IST)
              </label>
              <Input
                id="emp-join"
                type="date"
                required
                value={form.joiningDate}
                onChange={(e) => setForm((p) => ({ ...p, joiningDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-type" className="text-sm font-medium text-slate-700">
                Employment Type
              </label>
              <select
                id="emp-type"
                value={form.employmentType}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    employmentType: e.target.value as "full_time" | "part_time" | "contract",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="full_time">Full Time</option>
                <option value="part_time">Part Time</option>
                <option value="contract">Contract</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-salary" className="text-sm font-medium text-slate-700">
                Monthly Base CTC (INR)
              </label>
              <Input
                id="emp-salary"
                type="number"
                min={0}
                step="0.01"
                value={form.baseSalaryInr}
                onChange={(e) => setForm((p) => ({ ...p, baseSalaryInr: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="emp-pan" className="text-sm font-medium text-slate-700">
                PAN (Stored Masked)
              </label>
              <Input
                id="emp-pan"
                placeholder="ABCDE1234F"
                value={form.panNumber}
                onChange={(e) => setForm((p) => ({ ...p, panNumber: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-aadhaar" className="text-sm font-medium text-slate-700">
                Aadhaar Number (Encrypted at Rest)
              </label>
              <Input
                id="emp-aadhaar"
                placeholder="1234 5678 9012"
                maxLength={14}
                value={form.aadhaarNumber}
                onChange={(e) => setForm((p) => ({ ...p, aadhaarNumber: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="emp-bank" className="text-sm font-medium text-slate-700">
                Bank Name
              </label>
              <Input
                id="emp-bank"
                placeholder="HDFC Bank"
                value={form.bankName}
                onChange={(e) => setForm((p) => ({ ...p, bankName: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-acct" className="text-sm font-medium text-slate-700">
                Bank Account Number (Encrypted)
              </label>
              <Input
                id="emp-acct"
                placeholder="50100123456789"
                value={form.bankAccountNumber}
                onChange={(e) => setForm((p) => ({ ...p, bankAccountNumber: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-ifsc" className="text-sm font-medium text-slate-700">
                IFSC Code
              </label>
              <Input
                id="emp-ifsc"
                placeholder="HDFC0001234"
                maxLength={11}
                value={form.ifscCode}
                onChange={(e) => setForm((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="emp-emerg-name" className="text-sm font-medium text-slate-700">
                Emergency Contact Name
              </label>
              <Input
                id="emp-emerg-name"
                placeholder="Contact person"
                value={form.emergencyContactName}
                onChange={(e) => setForm((p) => ({ ...p, emergencyContactName: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="emp-emerg-phone" className="text-sm font-medium text-slate-700">
                Emergency Contact Phone
              </label>
              <Input
                id="emp-emerg-phone"
                placeholder="9876500001"
                value={form.emergencyContactPhone}
                onChange={(e) => setForm((p) => ({ ...p, emergencyContactPhone: e.target.value }))}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Registering..." : "Register Employee"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
