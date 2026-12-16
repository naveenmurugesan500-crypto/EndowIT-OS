"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Calendar, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils/cn";
import { ANALYTICS_DATE_PRESETS, type AnalyticsDatePreset } from "@/modules/analytics/filters";
import type { AnalyticsFilterOptions } from "@/modules/analytics/queries";

interface AnalyticsFilterBarProps {
  basePath: string;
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
  showCampaignAndSource?: boolean;
  showCourseFilter?: boolean;
  tabsAccess: {
    overview: boolean;
    crm: boolean;
    academics: boolean;
    marketing: boolean;
    finance?: boolean;
    hr?: boolean;
    assets?: boolean;
    reports?: boolean;
    management?: boolean;
  };
}

export function AnalyticsFilterBar({
  basePath,
  preset,
  fromDate,
  toDate,
  filters,
  selected,
  showCampaignAndSource = true,
  showCourseFilter = true,
  tabsAccess,
}: AnalyticsFilterBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [customFrom, setCustomFrom] = React.useState(fromDate);
  const [customTo, setCustomTo] = React.useState(toDate);

  const navigateWith = (overrides: {
    preset?: string;
    from?: string;
    to?: string;
    branchId?: string;
    courseId?: string;
    campaignId?: string;
    sourceId?: string;
  }) => {
    const qs = new URLSearchParams();
    const nextPreset = overrides.preset ?? preset;
    qs.set("preset", nextPreset);
    if (nextPreset === "custom") {
      qs.set("from", overrides.from ?? customFrom);
      qs.set("to", overrides.to ?? customTo);
    }
    const b = overrides.branchId ?? selected.branchId;
    const c = overrides.courseId ?? selected.courseId;
    const ca = overrides.campaignId ?? selected.campaignId;
    const s = overrides.sourceId ?? selected.sourceId;
    if (b && b !== "all") qs.set("branchId", b);
    if (showCourseFilter && c && c !== "all") qs.set("courseId", c);
    if (showCampaignAndSource && ca && ca !== "all") qs.set("campaignId", ca);
    if (showCampaignAndSource && s && s !== "all") qs.set("sourceId", s);
    router.push(`${basePath}?${qs.toString()}`);
  };

  const tabs = [
    { href: "/analytics", label: "Executive Overview", visible: tabsAccess.overview },
    { href: "/analytics/management", label: "Management Summary", visible: Boolean(tabsAccess.management) },
    { href: "/analytics/crm", label: "CRM Analytics", visible: tabsAccess.crm },
    { href: "/analytics/academics", label: "Academics Analytics", visible: tabsAccess.academics },
    { href: "/analytics/marketing", label: "Marketing Analytics", visible: tabsAccess.marketing },
    { href: "/analytics/finance", label: "Finance Analytics", visible: Boolean(tabsAccess.finance) },
    { href: "/analytics/hr", label: "HR Analytics", visible: Boolean(tabsAccess.hr) },
    { href: "/analytics/assets", label: "Asset Analytics", visible: Boolean(tabsAccess.assets) },
    { href: "/analytics/reports", label: "Reports Center", visible: Boolean(tabsAccess.reports) },
  ].filter((t) => t.visible);

  return (
    <div className="mb-6 space-y-3">
      {/* Sub-navigation tabs */}
      <nav className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3" aria-label="Analytics sections">
        {tabs.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-blue-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {/* Presets & Dimension Filters */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500">
              <Calendar className="h-3.5 w-3.5" /> IST Range:
            </span>
            {ANALYTICS_DATE_PRESETS.filter((p) => p.key !== "custom").map((p) => (
              <Button
                key={p.key}
                type="button"
                size="sm"
                variant={preset === p.key ? "default" : "outline"}
                onClick={() => navigateWith({ preset: p.key })}
              >
                {p.label}
              </Button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => router.push(basePath)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </Button>
        </div>

        <div className="flex flex-wrap items-end gap-2.5 border-t border-slate-100 pt-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigateWith({ preset: "custom", from: customFrom, to: customTo });
            }}
            className="flex flex-wrap items-end gap-1.5"
          >
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">From</label>
              <Input
                type="date"
                aria-label="Custom start date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-8 w-36 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">To</label>
              <Input
                type="date"
                aria-label="Custom end date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-8 w-36 text-xs"
              />
            </div>
            <Button type="submit" size="sm" variant={preset === "custom" ? "default" : "outline"}>
              Apply Range
            </Button>
          </form>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">Branch</label>
            <select
              aria-label="Filter by Branch"
              value={selected.branchId}
              onChange={(e) => navigateWith({ branchId: e.target.value })}
              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
            >
              <option value="all">All Accessible Branches</option>
              {filters.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {showCourseFilter ? (
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">Course</label>
              <select
                aria-label="Filter by Course"
                value={selected.courseId}
                onChange={(e) => navigateWith({ courseId: e.target.value })}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
              >
                <option value="all">All Courses</option>
                {filters.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {showCampaignAndSource ? (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Campaign</label>
                <select
                  aria-label="Filter by Campaign"
                  value={selected.campaignId}
                  onChange={(e) => navigateWith({ campaignId: e.target.value })}
                  className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                >
                  <option value="all">All Campaigns</option>
                  {filters.campaigns.map((ca) => (
                    <option key={ca.id} value={ca.id}>
                      {ca.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Lead Source</label>
                <select
                  aria-label="Filter by Lead Source"
                  value={selected.sourceId}
                  onChange={(e) => navigateWith({ sourceId: e.target.value })}
                  className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                >
                  <option value="all">All Sources</option>
                  {filters.sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
