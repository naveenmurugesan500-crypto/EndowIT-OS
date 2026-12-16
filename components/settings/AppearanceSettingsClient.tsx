"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Check, Monitor, Moon, Palette, RotateCcw, Save, Shield, Sun } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiPreferences } from "@/components/providers/UiPreferencesProvider";
import {
  ACCENT_PRESETS,
  type DashboardWidgetConfig,
  type DashboardWidgetId,
  type UiPreferences,
} from "@/lib/customization/types";
import { formatINR } from "@/lib/utils/currency";

const WIDGET_LABELS: Record<DashboardWidgetId, string> = {
  kpi_grid: "Operational KPI Summary Cards",
  quick_links: "Module Quick Launchers & Reports",
  role_scope: "Role Security & Currency Scope Card",
  recent_audits: "Recent Audit Activity Feed",
};

function moveWidget(
  widgets: DashboardWidgetConfig[],
  idx: number,
  dir: -1 | 1
): DashboardWidgetConfig[] {
  const sorted = [...widgets].sort((a, b) => a.order - b.order);
  const targetIdx = idx + dir;
  if (targetIdx < 0 || targetIdx >= sorted.length) return sorted;
  const copy = [...sorted];
  const tmp = copy[idx];
  copy[idx] = copy[targetIdx];
  copy[targetIdx] = tmp;
  return copy.map((w, i) => ({ ...w, order: i }));
}

export function AppearanceSettingsClient() {
  const {
    prefs,
    orgDefaults,
    canManageOrg,
    isSaving,
    updatePersonalPrefs,
    resetPersonalPrefs,
    saveOrgDefaults,
    resetOrgDefaults,
  } = useUiPreferences();

  const [tab, setTab] = React.useState<"personal" | "organization">("personal");
  const [orgDraft, setOrgDraft] = React.useState<UiPreferences>(orgDefaults);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const activeDraft = tab === "personal" ? prefs : orgDraft;

  const applyField = <K extends keyof UiPreferences>(key: K, val: UiPreferences[K]) => {
    setFeedback(null);
    if (tab === "personal") {
      void updatePersonalPrefs({ [key]: val }, true);
      setFeedback({ type: "ok", text: "Personal appearance preference updated and saved." });
    } else {
      setOrgDraft((prev) => ({ ...prev, [key]: val }));
    }
  };

  const handleSaveOrg = async () => {
    setFeedback(null);
    const res = await saveOrgDefaults(orgDraft);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error ?? "Failed to update global defaults" });
      return;
    }
    setFeedback({
      type: "ok",
      text: "Organization-wide UI defaults saved cleanly for all EndowIT OS staff.",
    });
  };

  const handleReset = async () => {
    setFeedback(null);
    if (tab === "personal") {
      await resetPersonalPrefs();
      setFeedback({
        type: "ok",
        text: "Personal overrides cleared. Inheriting organization defaults.",
      });
    } else {
      const res = await resetOrgDefaults();
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error ?? "Reset failed" });
        return;
      }
      setFeedback({
        type: "ok",
        text: "Organization-wide UI defaults reset to factory settings.",
      });
    }
  };

  const orderedWidgets = [...activeDraft.dashboardWidgets].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Appearance & Customization"
        description="Personalize theme, accent color, typography, layout density, sidebar behavior, INR formatting, and dashboard widgets."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={handleReset} disabled={isSaving}>
              <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {tab === "personal" ? "Reset to Org Defaults" : "Reset Factory Defaults"}
            </Button>
            {tab === "organization" && canManageOrg && (
              <Button type="button" onClick={handleSaveOrg} disabled={isSaving}>
                <Save className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {isSaving ? "Saving..." : "Save Organization Defaults"}
              </Button>
            )}
          </div>
        }
      />

      {/* Personal vs Organization Admin Scope Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab("personal")}
          className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            tab === "personal"
              ? "endowit-accent-bg"
              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
          }`}
        >
          My Personal Preferences
        </button>
        {canManageOrg && (
          <button
            type="button"
            onClick={() => {
              setOrgDraft(orgDefaults);
              setTab("organization");
            }}
            data-testid="appearance-org-tab"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              tab === "organization"
                ? "endowit-accent-bg"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            Organization Global Defaults
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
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
        {/* Theme & Accent Color */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Palette className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Theme & Primary Accent
            </CardTitle>
            <CardDescription>
              Switch immediately across light mode, dark mode, system preference, and brand accents.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Color Mode
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "light", label: "Light", Icon: Sun },
                    { id: "dark", label: "Dark", Icon: Moon },
                    { id: "system", label: "System", Icon: Monitor },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const selected = activeDraft.theme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`theme-option-${id}`}
                      onClick={() => applyField("theme", id)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                        selected
                          ? "border-blue-600 endowit-accent-soft"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Accent & Brand Color
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(Object.keys(ACCENT_PRESETS) as Array<keyof typeof ACCENT_PRESETS>).map((key) => {
                  const preset = ACCENT_PRESETS[key];
                  const selected = activeDraft.accentColor === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid={`accent-option-${key}`}
                      onClick={() => applyField("accentColor", key)}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium ${
                        selected ? "border-blue-600 ring-1 ring-blue-600" : "border-slate-200"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="h-3.5 w-3.5 rounded-full"
                          style={{ backgroundColor: preset.swatch }}
                        />
                        {preset.label}
                      </span>
                      {selected && <Check className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Typography & Density */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Typography & Layout Density</CardTitle>
            <CardDescription>
              Unified font rendering with full Indian Rupee (₹) glyph support and spacing presets.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="pref-font-family" className="text-xs font-medium text-slate-700">
                  UI Font Family
                </label>
                <select
                  id="pref-font-family"
                  value={activeDraft.fontFamily}
                  onChange={(e) =>
                    applyField("fontFamily", e.target.value as UiPreferences["fontFamily"])
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="plus_jakarta">Plus Jakarta Sans + Noto Sans (Default)</option>
                  <option value="inter">Inter + Noto Sans</option>
                  <option value="system">System UI Sans</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-font-size" className="text-xs font-medium text-slate-700">
                  Base Font Size
                </label>
                <select
                  id="pref-font-size"
                  value={activeDraft.fontSize}
                  onChange={(e) =>
                    applyField("fontSize", e.target.value as UiPreferences["fontSize"])
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="sm">Compact (14px)</option>
                  <option value="md">Standard (15px)</option>
                  <option value="lg">Large (16px)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-layout-density" className="text-xs font-medium text-slate-700">
                  Workspace Layout Density
                </label>
                <select
                  id="pref-layout-density"
                  value={activeDraft.layoutDensity}
                  onChange={(e) =>
                    applyField("layoutDensity", e.target.value as UiPreferences["layoutDensity"])
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="compact">Compact</option>
                  <option value="comfortable">Comfortable</option>
                  <option value="spacious">Spacious</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-table-density" className="text-xs font-medium text-slate-700">
                  Data Table Row Density
                </label>
                <select
                  id="pref-table-density"
                  value={activeDraft.tableDensity}
                  onChange={(e) =>
                    applyField("tableDensity", e.target.value as UiPreferences["tableDensity"])
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="compact">Compact Rows</option>
                  <option value="default">Default Rows</option>
                  <option value="comfortable">Comfortable Rows</option>
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Navigation, Dates & Currency Formatting */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Navigation, Date & INR Currency Formatting</CardTitle>
            <CardDescription>
              Configure sidebar sizing, landing route, IST date display, and Indian numbering format.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="pref-sidebar-width" className="text-xs font-medium text-slate-700">
                  Expanded Sidebar Width
                </label>
                <select
                  id="pref-sidebar-width"
                  value={activeDraft.sidebarWidth}
                  onChange={(e) =>
                    applyField("sidebarWidth", e.target.value as UiPreferences["sidebarWidth"])
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="narrow">Narrow (232px)</option>
                  <option value="default">Default (256px)</option>
                  <option value="wide">Wide (288px)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-default-dash" className="text-xs font-medium text-slate-700">
                  Default Landing Dashboard
                </label>
                <select
                  id="pref-default-dash"
                  value={activeDraft.defaultDashboard}
                  onChange={(e) =>
                    applyField(
                      "defaultDashboard",
                      e.target.value as UiPreferences["defaultDashboard"]
                    )
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="/dashboard">Home Dashboard (/dashboard)</option>
                  <option value="/analytics">Executive Analytics (/analytics)</option>
                  <option value="/crm/dashboard">CRM Overview (/crm/dashboard)</option>
                  <option value="/finance">Finance Dashboard (/finance)</option>
                  <option value="/hr">HR Overview (/hr)</option>
                  <option value="/marketing">Marketing Overview (/marketing)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-date-format" className="text-xs font-medium text-slate-700">
                  Date Display Format (Asia/Kolkata)
                </label>
                <select
                  id="pref-date-format"
                  value={activeDraft.dateFormat}
                  onChange={(e) =>
                    applyField("dateFormat", e.target.value as UiPreferences["dateFormat"])
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="dd_mmm_yyyy">16 Dec 2026</option>
                  <option value="dd_mm_yyyy">16/12/2026</option>
                  <option value="yyyy_mm_dd">2026-12-16</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="pref-currency-dec" className="text-xs font-medium text-slate-700">
                  INR Decimal Display
                </label>
                <select
                  id="pref-currency-dec"
                  value={activeDraft.currencyDecimals}
                  onChange={(e) =>
                    applyField(
                      "currencyDecimals",
                      e.target.value as UiPreferences["currencyDecimals"]
                    )
                  }
                  className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="always_2">Standard Decimals (₹1,25,000.00)</option>
                  <option value="whole">Whole Rupees (₹1,25,000)</option>
                  <option value="auto">Smart (Hide .00 when whole)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={activeDraft.sidebarCollapsed}
                  onChange={(e) => applyField("sidebarCollapsed", e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Start with left sidebar minimized
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={activeDraft.compactCurrency}
                  onChange={(e) => applyField("compactCurrency", e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Compact summary INR (₹1.25L / ₹1.5Cr)
              </label>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <span className="text-slate-500">Live Indian Rupee Preview: </span>
              <strong className="inr-currency text-sm text-slate-900">
                {formatINR(125000.5, {
                  decimals:
                    activeDraft.currencyDecimals === "whole"
                      ? false
                      : activeDraft.currencyDecimals === "auto"
                        ? "auto"
                        : true,
                  compact: activeDraft.compactCurrency,
                })}
              </strong>
              <span className="mx-2 text-slate-400">|</span>
              <strong className="inr-currency text-sm text-slate-900">
                {formatINR(125000, {
                  decimals:
                    activeDraft.currencyDecimals === "whole"
                      ? false
                      : activeDraft.currencyDecimals === "auto"
                        ? "auto"
                        : true,
                })}
              </strong>
            </div>
          </CardContent>
        </Card>

        {/* Dashboard Widget Visibility & Ordering */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dashboard Widgets & Order</CardTitle>
            <CardDescription>
              Toggle visibility and arrange widget sequence on your Home Dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {orderedWidgets.map((widget, idx) => (
              <div
                key={widget.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <label className="flex items-center gap-2.5 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={widget.visible}
                    onChange={(e) => {
                      const next = orderedWidgets.map((w) =>
                        w.id === widget.id ? { ...w, visible: e.target.checked } : w
                      );
                      applyField("dashboardWidgets", next);
                    }}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>{WIDGET_LABELS[widget.id]}</span>
                  <Badge variant={widget.visible ? "success" : "default"}>
                    {widget.visible ? "Visible" : "Hidden"}
                  </Badge>
                </label>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={idx === 0}
                    onClick={() => applyField("dashboardWidgets", moveWidget(orderedWidgets, idx, -1))}
                    aria-label={`Move ${WIDGET_LABELS[widget.id]} up`}
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={idx === orderedWidgets.length - 1}
                    onClick={() => applyField("dashboardWidgets", moveWidget(orderedWidgets, idx, 1))}
                    aria-label={`Move ${WIDGET_LABELS[widget.id]} down`}
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
