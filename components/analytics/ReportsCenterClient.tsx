"use client";

import * as React from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { triggerDownload } from "@/lib/utils/download";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import type { AnalyticsDatePreset } from "@/modules/analytics/filters";
import type { AnalyticsTabsAccess } from "@/modules/analytics/permissions";
import type { AnalyticsFilterOptions } from "@/modules/analytics/queries";
import type { ReportCatalogItem } from "@/modules/analytics/reports-engine";

interface ReportsCenterClientProps {
  reports: ReportCatalogItem[];
  preset: AnalyticsDatePreset;
  fromDate: string;
  toDate: string;
  filters: AnalyticsFilterOptions;
  selected: {
    branchId: string;
    courseId: string;
    campaignId: string;
    sourceId: string;
  };
  tabsAccess: AnalyticsTabsAccess;
}

export function ReportsCenterClient({
  reports,
  preset,
  fromDate,
  toDate,
  filters,
  selected,
  tabsAccess,
}: ReportsCenterClientProps) {
  const buildExportUrl = (reportKey: string, format: "csv" | "xlsx" | "pdf") => {
    const qs = new URLSearchParams();
    qs.set("report", reportKey);
    qs.set("format", format);
    qs.set("preset", preset);
    if (preset === "custom") {
      qs.set("from", fromDate);
      qs.set("to", toDate);
    }
    if (selected.branchId !== "all") qs.set("branchId", selected.branchId);
    if (selected.courseId !== "all") qs.set("courseId", selected.courseId);
    if (selected.campaignId !== "all") qs.set("campaignId", selected.campaignId);
    if (selected.sourceId !== "all") qs.set("sourceId", selected.sourceId);
    return `/api/analytics/reports/export?${qs.toString()}`;
  };

  return (
    <div>
      <PageHeader
        title="Central Reports & Export Hub"
        description="RBAC-governed CSV, Excel (.xlsx) & PDF exports with report titles, applied filters, IST timestamps & INR formatting."
      />

      <AnalyticsFilterBar
        basePath="/analytics/reports"
        preset={preset}
        fromDate={fromDate}
        toDate={toDate}
        filters={filters}
        selected={selected}
        showCampaignAndSource={true}
        tabsAccess={tabsAccess}
      />

      {reports.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-xs text-slate-600">
            No report definitions are accessible under your current role permissions.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {reports.map((rep) => (
            <Card key={rep.key} className="flex flex-col justify-between border-slate-200">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm font-semibold text-slate-900">{rep.title}</CardTitle>
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                    {rep.category}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs text-slate-600">{rep.description}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => triggerDownload(buildExportUrl(rep.key, "csv"))}
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => triggerDownload(buildExportUrl(rep.key, "xlsx"))}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                    Excel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => triggerDownload(buildExportUrl(rep.key, "pdf"))}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    PDF
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
