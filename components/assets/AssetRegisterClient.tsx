"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Edit2, Eye, Plus } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import { triggerDownload } from "@/lib/utils/download";
import { createAssetAction, updateAssetAction } from "@/modules/assets/actions";
import type { AssetCategoryRow, AssetRow } from "@/modules/assets/queries";
import type { BranchOption } from "@/modules/academics/branches/queries";

interface AssetRegisterClientProps {
  rows: AssetRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  categories: AssetCategoryRow[];
  branches: BranchOption[];
  departments: Array<{ id: string; name: string }>;
  vendors: Array<{ id: string; name: string; branch_id: string }>;
  canCreate: boolean;
  canEdit: boolean;
  initialFilters: {
    search: string;
    categoryId: string;
    branchId: string;
    departmentId: string;
    status: string;
    condition: string;
  };
}

export function AssetRegisterClient({
  rows,
  totalCount,
  page,
  pageSize,
  categories,
  branches,
  departments,
  vendors,
  canCreate,
  canEdit,
  initialFilters,
}: AssetRegisterClientProps) {
  const router = useRouter();
  const todayIst = getISTTodayISO();
  const [search, setSearch] = React.useState(initialFilters.search);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<AssetRow | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = React.useState({
    assetName: "",
    categoryId: categories[0]?.id ?? "",
    brand: "",
    model: "",
    serialNumber: "",
    purchaseDate: todayIst,
    purchaseCostInr: "45000",
    vendorId: "",
    vendorName: "",
    warrantyStartDate: todayIst,
    warrantyEndDate: "",
    warrantyProvider: "",
    warrantyReferenceNo: "",
    branchId: branches[0]?.id ?? "",
    departmentId: departments[0]?.id ?? "",
    location: "",
    condition: "new" as "new" | "good" | "fair" | "needs_repair" | "retired",
    financeAlreadyRecorded: false,
    notes: "",
  });

  const navigateWithFilters = (patch: Partial<typeof initialFilters> & { page?: number }) => {
    const next = { ...initialFilters, ...patch };
    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.categoryId) params.set("categoryId", next.categoryId);
    if (next.branchId) params.set("branchId", next.branchId);
    if (next.departmentId) params.set("departmentId", next.departmentId);
    if (next.status) params.set("status", next.status);
    if (next.condition) params.set("condition", next.condition);
    if (patch.page && patch.page > 1) params.set("page", String(patch.page));
    const qs = params.toString();
    router.push(qs ? `/assets/register?${qs}` : "/assets/register");
  };

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      assetName: "",
      categoryId: categories[0]?.id ?? "",
      brand: "",
      model: "",
      serialNumber: "",
      purchaseDate: todayIst,
      purchaseCostInr: "45000",
      vendorId: "",
      vendorName: "",
      warrantyStartDate: todayIst,
      warrantyEndDate: "",
      warrantyProvider: "",
      warrantyReferenceNo: "",
      branchId: branches[0]?.id ?? "",
      departmentId: departments[0]?.id ?? "",
      location: "",
      condition: "new",
      financeAlreadyRecorded: false,
      notes: "",
    });
    setModalOpen(true);
  };

  const openEditModal = (row: AssetRow) => {
    setEditing(row);
    setForm({
      assetName: row.asset_name,
      categoryId: row.category_id ?? categories[0]?.id ?? "",
      brand: row.brand ?? "",
      model: row.model ?? "",
      serialNumber: row.serial_number ?? "",
      purchaseDate: row.purchase_date ?? "",
      purchaseCostInr: String(row.purchase_cost_inr),
      vendorId: row.vendor_id ?? "",
      vendorName: row.vendor_name ?? "",
      warrantyStartDate: row.warranty_start_date ?? "",
      warrantyEndDate: row.warranty_end_date ?? "",
      warrantyProvider: row.warranty_provider ?? "",
      warrantyReferenceNo: row.warranty_reference_no ?? "",
      branchId: row.branch_id ?? branches[0]?.id ?? "",
      departmentId: row.department_id ?? "",
      location: row.location ?? "",
      condition: (row.condition as "new" | "good" | "fair" | "needs_repair" | "retired") ?? "good",
      financeAlreadyRecorded: row.finance_already_recorded,
      notes: row.notes ?? "",
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const payload = {
      ...form,
      id: editing?.id,
      vendorId: form.vendorId || null,
      departmentId: form.departmentId || null,
      purchaseCostInr: Number(form.purchaseCostInr || 0),
      status: (editing?.status as "available" | "assigned" | "maintenance" | "retired" | "disposed") ?? "available",
    };
    if (editing) {
      const res = await updateAssetAction(payload);
      setSaving(false);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setModalOpen(false);
      setFeedback({ type: "ok", text: "Asset record updated." });
    } else {
      const res = await createAssetAction(payload);
      setSaving(false);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setModalOpen(false);
      setFeedback({ type: "ok", text: `Registered asset ${res.data.assetCode}.` });
    }
    router.refresh();
  };

  const columns: DataTableColumn<AssetRow>[] = [
    {
      key: "asset",
      header: "Asset",
      cell: (row) => (
        <div>
          <Link href={`/assets/${row.id}`} className="font-semibold text-slate-900 hover:underline">
            {row.asset_name}
          </Link>
          <p className="font-mono text-xs text-slate-500">
            {row.asset_code} {row.serial_number ? `· SN: ${row.serial_number}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "cat",
      header: "Category & Model",
      cell: (row) => (
        <div>
          <p className="text-sm font-medium text-slate-800">{row.category_name}</p>
          <p className="text-xs text-slate-500">
            {[row.brand, row.model].filter(Boolean).join(" ") || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "loc",
      header: "Branch / Location",
      cell: (row) => (
        <div>
          <p className="text-sm text-slate-800">{row.branch_name ?? "—"}</p>
          <p className="text-xs text-slate-500">
            {[row.department_name, row.location].filter(Boolean).join(" · ") || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "cost",
      header: "Purchase Cost",
      align: "right",
      cell: (row) => <CurrencyText value={row.purchase_cost_inr} />,
    },
    {
      key: "cond",
      header: "Condition",
      cell: (row) => <StatusBadge status={row.condition} />,
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => (
        <div>
          <StatusBadge status={row.status} />
          {row.assigned_employee_name && (
            <p className="mt-0.5 text-xs text-slate-500">{row.assigned_employee_name}</p>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) => (
        <div className="flex justify-end gap-1.5">
          {canEdit && (
            <Button type="button" size="sm" variant="outline" onClick={() => openEditModal(row)}>
              <Edit2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
              Edit
            </Button>
          )}
          <Link
            href={`/assets/${row.id}`}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            View
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Asset & Equipment Register"
        description="Track academy laptops, desktops, projectors, networking hardware, classroom fixtures, and warranty schedules."
        actions={
          canCreate ? (
            <Button type="button" onClick={openCreateModal}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Register Asset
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
        caption="Academy equipment register"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          navigateWithFilters({ search: val, page: 1 });
        }}
        searchPlaceholder="Search asset code, name, brand, model, or serial..."
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => navigateWithFilters({ page: nextPage })}
        onExportCsv={() => triggerDownload("/api/exports/assets_register?format=csv")}
        onExportXlsx={() => triggerDownload("/api/exports/assets_register?format=xlsx")}
        filterSlot={
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by category"
              value={initialFilters.categoryId}
              onChange={(e) => navigateWithFilters({ categoryId: e.target.value, page: 1 })}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by branch"
              value={initialFilters.branchId}
              onChange={(e) => navigateWithFilters({ branchId: e.target.value, page: 1 })}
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
              value={initialFilters.status}
              onChange={(e) => navigateWithFilters({ status: e.target.value, page: 1 })}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="available">Available</option>
              <option value="assigned">Assigned</option>
              <option value="maintenance">Maintenance</option>
              <option value="retired">Retired</option>
            </select>
          </div>
        }
        emptyMessage="No equipment matching current filters."
      />

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Asset — ${editing.asset_code}` : "Register New Asset"}
        description="Assigns an automatic unique AST-YYYY-XXXX asset code and initializes audit history."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ast-name" className="text-sm font-medium text-slate-700">
                Asset Name
              </label>
              <Input
                id="ast-name"
                required
                placeholder="e.g. Dell Latitude 5440"
                value={form.assetName}
                onChange={(e) => setForm((p) => ({ ...p, assetName: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-cat" className="text-sm font-medium text-slate-700">
                Category
              </label>
              <select
                id="ast-cat"
                required
                value={form.categoryId}
                onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="ast-brand" className="text-sm font-medium text-slate-700">
                Brand
              </label>
              <Input
                id="ast-brand"
                placeholder="Dell / Epson / Cisco"
                value={form.brand}
                onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-model" className="text-sm font-medium text-slate-700">
                Model
              </label>
              <Input
                id="ast-model"
                placeholder="Latitude 5440"
                value={form.model}
                onChange={(e) => setForm((p) => ({ ...p, model: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-sn" className="text-sm font-medium text-slate-700">
                Serial Number
              </label>
              <Input
                id="ast-sn"
                placeholder="Unique S/N"
                value={form.serialNumber}
                onChange={(e) => setForm((p) => ({ ...p, serialNumber: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="ast-branch" className="text-sm font-medium text-slate-700">
                Branch
              </label>
              <select
                id="ast-branch"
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
              <label htmlFor="ast-dept" className="text-sm font-medium text-slate-700">
                Department
              </label>
              <select
                id="ast-dept"
                value={form.departmentId}
                onChange={(e) => setForm((p) => ({ ...p, departmentId: e.target.value }))}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Shared / General</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-loc" className="text-sm font-medium text-slate-700">
                Classroom / Location
              </label>
              <Input
                id="ast-loc"
                placeholder="Lab 2 / Room 104"
                value={form.location}
                onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="ast-pdate" className="text-sm font-medium text-slate-700">
                Purchase Date
              </label>
              <Input
                id="ast-pdate"
                type="date"
                value={form.purchaseDate}
                onChange={(e) => setForm((p) => ({ ...p, purchaseDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-cost" className="text-sm font-medium text-slate-700">
                Purchase Cost (INR)
              </label>
              <Input
                id="ast-cost"
                type="number"
                min={0}
                step="0.01"
                value={form.purchaseCostInr}
                onChange={(e) => setForm((p) => ({ ...p, purchaseCostInr: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-vendor" className="text-sm font-medium text-slate-700">
                Vendor
              </label>
              {vendors.length > 0 ? (
                <select
                  id="ast-vendor"
                  value={form.vendorId}
                  onChange={(e) => setForm((p) => ({ ...p, vendorId: e.target.value }))}
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="">Manual Vendor Entry</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id="ast-vendor"
                  placeholder="Supplier name"
                  value={form.vendorName}
                  onChange={(e) => setForm((p) => ({ ...p, vendorName: e.target.value }))}
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="ast-wstart" className="text-sm font-medium text-slate-700">
                Warranty Start
              </label>
              <Input
                id="ast-wstart"
                type="date"
                value={form.warrantyStartDate}
                onChange={(e) => setForm((p) => ({ ...p, warrantyStartDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-wend" className="text-sm font-medium text-slate-700">
                Warranty Expiry
              </label>
              <Input
                id="ast-wend"
                type="date"
                value={form.warrantyEndDate}
                onChange={(e) => setForm((p) => ({ ...p, warrantyEndDate: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-cond" className="text-sm font-medium text-slate-700">
                Condition
              </label>
              <select
                id="ast-cond"
                value={form.condition}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    condition: e.target.value as "new" | "good" | "fair" | "needs_repair" | "retired",
                  }))
                }
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="new">New</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs Repair</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ast-wprov" className="text-sm font-medium text-slate-700">
                Warranty Provider
              </label>
              <Input
                id="ast-wprov"
                placeholder="e.g. Dell ProSupport India"
                value={form.warrantyProvider}
                onChange={(e) => setForm((p) => ({ ...p, warrantyProvider: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ast-wref" className="text-sm font-medium text-slate-700">
                Warranty Reference #
              </label>
              <Input
                id="ast-wref"
                placeholder="Contract / Tag ID"
                value={form.warrantyReferenceNo}
                onChange={(e) => setForm((p) => ({ ...p, warrantyReferenceNo: e.target.value }))}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="ast-fin-rec"
              type="checkbox"
              checked={form.financeAlreadyRecorded}
              onChange={(e) =>
                setForm((p) => ({ ...p, financeAlreadyRecorded: e.target.checked }))
              }
              className="h-4 w-4 rounded border-slate-300"
            />
            <label htmlFor="ast-fin-rec" className="text-xs text-slate-700">
              Purchase already booked in Finance AP / Expenses (prevent duplicate GL journal)
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : editing ? "Save Changes" : "Register Asset"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
