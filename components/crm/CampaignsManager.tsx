"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Plus } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import { getISTTodayISO } from "@/lib/utils/date";
import { CAMPAIGN_PLATFORMS } from "@/modules/crm/constants";
import { createCampaignAction, updateCampaignAction } from "@/modules/crm/campaigns/actions";
import type { CampaignMetricRow } from "@/modules/crm/campaigns/queries";
import {
  createCampaignSchema,
  updateCampaignSchema,
  type CreateCampaignInput,
  type UpdateCampaignInput,
} from "@/modules/crm/campaigns/schemas";

interface CampaignsManagerProps {
  rows: CampaignMetricRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  search: string;
  platformFilter: string;
  statusFilter: string;
  totals: {
    totalBudgetInr: number;
    totalSpendInr: number;
    totalLeads: number;
    totalAdmissions: number;
  };
  canManage: boolean;
  metaConfigured: boolean;
}

export function CampaignsManager({
  rows,
  totalCount,
  page,
  pageSize,
  search,
  platformFilter,
  statusFilter,
  totals,
  canManage,
  metaConfigured,
}: CampaignsManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [searchInput, setSearchInput] = React.useState(search);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CampaignMetricRow | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const form = useForm<CreateCampaignInput & { campaignId?: string }>({
    resolver: zodResolver(editing ? updateCampaignSchema : createCampaignSchema) as never,
    defaultValues: {
      name: "",
      platform: "meta_ads",
      externalCampaignId: "",
      adsetName: "",
      adName: "",
      budgetInr: 0,
      spendInr: 0,
      startDate: getISTTodayISO(),
      endDate: "",
      status: "active",
      notes: "",
    },
  });

  React.useEffect(() => {
    if (editing) {
      form.reset({
        campaignId: editing.id,
        name: editing.name,
        platform: (editing.platform as "meta_ads") ?? "manual",
        externalCampaignId: editing.external_campaign_id ?? "",
        adsetName: editing.adset_name ?? "",
        adName: editing.ad_name ?? "",
        budgetInr: editing.budget_inr,
        spendInr: editing.spend_inr,
        startDate: editing.start_date,
        endDate: editing.end_date ?? "",
        status: (editing.status as "active") ?? "active",
        notes: "",
      });
    } else {
      form.reset({
        name: "",
        platform: "meta_ads",
        externalCampaignId: "",
        adsetName: "",
        adName: "",
        budgetInr: 0,
        spendInr: 0,
        startDate: getISTTodayISO(),
        endDate: "",
        status: "active",
        notes: "",
      });
    }
  }, [editing, modalOpen, form]);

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

  const handleCloseModal = () => {
    setServerError(null);
    setModalOpen(false);
    setEditing(null);
  };

  const onSubmit = async (values: CreateCampaignInput & { campaignId?: string }) => {
    setServerError(null);
    setFeedback(null);
    if (editing) {
      const res = await updateCampaignAction({
        ...(values as UpdateCampaignInput),
        campaignId: editing.id,
      });
      if (!res.ok) {
        setServerError(res.error);
        return;
      }
      setFeedback({ type: "ok", message: `Updated campaign "${values.name}".` });
      handleCloseModal();
      router.refresh();
    } else {
      const res = await createCampaignAction(values);
      if (!res.ok) {
        setServerError(res.error);
        return;
      }
      setFeedback({ type: "ok", message: `Created campaign "${values.name}".` });
      handleCloseModal();
      router.refresh();
    }
  };

  const handleExport = (format: "csv" | "xlsx") => {
    const params = new URLSearchParams();
    params.set("format", format);
    if (search) params.set("search", search);
    if (platformFilter !== "all") params.set("platform", platformFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    triggerDownload(`/api/exports/campaigns?${params.toString()}`);
  };

  const overallCpl =
    totals.totalLeads > 0 ? totals.totalSpendInr / totals.totalLeads : 0;

  const columns: DataTableColumn<CampaignMetricRow>[] = [
    {
      key: "name",
      header: "Campaign & Ad Hierarchy",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.name}</div>
          <div className="text-xs text-slate-500">
            {row.external_campaign_id ? `ID: ${row.external_campaign_id}` : "Manual campaign"}
            {row.adset_name ? ` · AdSet: ${row.adset_name}` : ""}
            {row.ad_name ? ` · Ad: ${row.ad_name}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "platform",
      header: "Platform",
      cell: (row) => (
        <Badge variant="info">
          {CAMPAIGN_PLATFORMS.find((p) => p.key === row.platform)?.label ?? row.platform}
        </Badge>
      ),
    },
    {
      key: "budget_spend",
      header: "Budget / Spend",
      align: "right",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-medium text-slate-900">
            <CurrencyText value={row.spend_inr} decimals={false} />
          </div>
          <div className="text-slate-500">
            Budget: <CurrencyText value={row.budget_inr} decimals={false} />
          </div>
        </div>
      ),
    },
    {
      key: "funnel",
      header: "Leads / Admissions",
      align: "right",
      cell: (row) => (
        <div className="text-xs">
          <div className="font-mono font-medium text-slate-900">
            {row.leads_generated} leads
          </div>
          <div className="font-mono text-emerald-700">{row.admissions_count} enrolled</div>
        </div>
      ),
    },
    {
      key: "unit_economics",
      header: "CPL / CPA / Conv.",
      align: "right",
      cell: (row) => (
        <div className="text-xs">
          <div>
            CPL: <CurrencyText value={row.cost_per_lead_inr} />
          </div>
          <div className="text-slate-500">
            CPA: <CurrencyText value={row.cost_per_admission_inr} /> · {row.conversion_rate_pct}%
          </div>
        </div>
      ),
    },
    {
      key: "dates",
      header: "Dates",
      cell: (row) => (
        <div className="text-xs text-slate-600">
          <DateTimeText value={row.start_date} />
          {row.end_date ? (
            <>
              {" → "}
              <DateTimeText value={row.end_date} />
            </>
          ) : (
            " → Ongoing"
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) =>
        canManage ? (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label={`Edit ${row.name}`}
            onClick={() => {
              setEditing(row);
              setModalOpen(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <CardTitle className="text-sm text-slate-600">Total Spend</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-2xl font-semibold">
            <CurrencyText value={totals.totalSpendInr} decimals={false} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <CardTitle className="text-sm text-slate-600">Leads Generated</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-2xl font-semibold">
            {totals.totalLeads.toLocaleString("en-IN")}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <CardTitle className="text-sm text-slate-600">Admissions</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-2xl font-semibold text-emerald-700">
            {totals.totalAdmissions.toLocaleString("en-IN")}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="border-b-0 pb-2">
            <CardTitle className="text-sm text-slate-600">Blended Cost / Lead</CardTitle>
          </CardHeader>
          <CardContent className="pt-0 text-2xl font-semibold">
            <CurrencyText value={overallCpl} />
          </CardContent>
        </Card>
      </div>

      {feedback ? (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-500">
          Meta Graph API Sync:{" "}
          <strong className="text-slate-700">
            {metaConfigured ? "Configured" : "Manual mode (ready for Meta Graph API credentials)"}
          </strong>
        </span>

        {canManage ? (
          <Button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Campaign
          </Button>
        ) : null}
      </div>

      <DataTable
        caption="Marketing campaigns and unit economics"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search campaign, ID, ad set, or ad..."
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filter by platform"
              value={platformFilter}
              onChange={(e) => updateParams({ platform: e.target.value, page: "1" })}
              className="w-40"
            >
              <option value="all">All Platforms</option>
              {CAMPAIGN_PLATFORMS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => updateParams({ status: e.target.value, page: "1" })}
              className="w-36"
            >
              <option value="all">All Statuses</option>
              <option value="planned">Planned</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
            </Select>
          </div>
        }
        onExportCsv={() => handleExport("csv")}
        onExportXlsx={() => handleExport("xlsx")}
        page={page}
        pageSize={pageSize}
        totalCount={totalCount}
        onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
      />

      <ModalDialog
        open={modalOpen}
        onClose={handleCloseModal}
        title={editing ? `Edit Campaign · ${editing.name}` : "Create Campaign"}
        description="Track budget, spend (INR), ad set/ad identifiers, and lead attribution."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="camp-name">Campaign Name *</Label>
              <Input id="camp-name" autoFocus required {...form.register("name")} />
              {form.formState.errors.name ? (
                <p className="text-xs text-rose-600">{form.formState.errors.name.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-platform">Platform *</Label>
              <Select id="camp-platform" {...form.register("platform")}>
                {CAMPAIGN_PLATFORMS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-ext-id">External Campaign ID</Label>
              <Input
                id="camp-ext-id"
                placeholder="e.g., Meta/Google Campaign ID"
                {...form.register("externalCampaignId")}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-status">Status</Label>
              <Select id="camp-status" {...form.register("status")}>
                <option value="planned">Planned</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-adset">Ad Set Name</Label>
              <Input id="camp-adset" {...form.register("adsetName")} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-ad">Ad Name</Label>
              <Input id="camp-ad" {...form.register("adName")} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-budget">Budget (INR ₹)</Label>
              <Input id="camp-budget" inputMode="decimal" {...form.register("budgetInr")} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-spend">Actual Spend (INR ₹)</Label>
              <Input id="camp-spend" inputMode="decimal" {...form.register("spendInr")} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-start">Start Date *</Label>
              <Input id="camp-start" type="date" required {...form.register("startDate")} />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-end">End Date (Optional)</Label>
              <Input id="camp-end" type="date" {...form.register("endDate")} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="camp-notes">Notes</Label>
            <Textarea id="camp-notes" {...form.register("notes")} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={handleCloseModal}>
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Saving..." : editing ? "Save Campaign" : "Create Campaign"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
