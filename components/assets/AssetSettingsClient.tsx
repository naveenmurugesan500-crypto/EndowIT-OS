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
import { saveAssetCategoryAction } from "@/modules/assets/actions";

interface CategoryRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_individual_tracked: boolean;
  default_warranty_months: number;
  is_active: boolean;
  asset_count: number;
}

interface AssetSettingsClientProps {
  categories: CategoryRow[];
  canManageSettings: boolean;
}

export function AssetSettingsClient({
  categories,
  canManageSettings,
}: AssetSettingsClientProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = React.useState({
    code: "",
    name: "",
    description: "",
    isIndividualTracked: true,
    defaultWarrantyMonths: "12",
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveAssetCategoryAction({
      ...form,
      defaultWarrantyMonths: Number(form.defaultWarrantyMonths || 12),
      isActive: true,
    });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setOpen(false);
    setForm({
      code: "",
      name: "",
      description: "",
      isIndividualTracked: true,
      defaultWarrantyMonths: "12",
    });
    setFeedback({ type: "ok", text: "Asset category saved." });
    router.refresh();
  };

  const columns: DataTableColumn<CategoryRow>[] = [
    {
      key: "code",
      header: "Code",
      cell: (row) => <span className="font-mono text-xs font-semibold text-slate-800">{row.code}</span>,
    },
    {
      key: "name",
      header: "Category",
      cell: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          {row.description && <p className="text-xs text-slate-500">{row.description}</p>}
        </div>
      ),
    },
    {
      key: "mode",
      header: "Tracking Rule",
      cell: (row) => (
        <span className="text-xs text-slate-700">
          {row.is_individual_tracked ? "Individual custody" : "Room / Shared equipment"}
        </span>
      ),
    },
    {
      key: "warranty",
      header: "Default Warranty",
      align: "right",
      cell: (row) => `${row.default_warranty_months} mo`,
    },
    {
      key: "count",
      header: "Assets",
      align: "right",
      cell: (row) => String(row.asset_count),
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
        title="Asset Categories & Settings"
        description="Configure equipment categories, individual vs room tracking rules, and default warranty durations."
        actions={
          canManageSettings ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Add Category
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
        caption="Configured asset categories"
        columns={columns}
        rows={categories}
        rowKey={(r) => r.id}
      />

      <ModalDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Add Asset Category"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="acat-code" className="text-sm font-medium text-slate-700">
                Code
              </label>
              <Input
                id="acat-code"
                required
                placeholder="e.g. tablet"
                value={form.code}
                onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="acat-warr" className="text-sm font-medium text-slate-700">
                Default Warranty (mo)
              </label>
              <Input
                id="acat-warr"
                type="number"
                min={0}
                max={120}
                value={form.defaultWarrantyMonths}
                onChange={(e) => setForm((p) => ({ ...p, defaultWarrantyMonths: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="acat-name" className="text-sm font-medium text-slate-700">
              Category Name
            </label>
            <Input
              id="acat-name"
              required
              placeholder="e.g. Drawing Tablet"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="acat-desc" className="text-sm font-medium text-slate-700">
              Description
            </label>
            <Input
              id="acat-desc"
              placeholder="Optional description"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
          <div className="flex items-center gap-2">
            <input
              id="acat-indiv"
              type="checkbox"
              checked={form.isIndividualTracked}
              onChange={(e) => setForm((p) => ({ ...p, isIndividualTracked: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-300"
            />
            <label htmlFor="acat-indiv" className="text-sm text-slate-700">
              Individual serial-level staff custody tracking
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Category"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
