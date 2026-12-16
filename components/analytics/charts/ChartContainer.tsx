"use client";

import * as React from "react";
import { AlertCircle, BarChart3 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const ANALYTICS_PALETTE = [
  "#1e3a8a", // Deep Navy
  "#2563eb", // Royal Blue
  "#0ea5e9", // Sky Blue
  "#0284c7", // Cerulean
  "#6366f1", // Indigo
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#e11d48", // Rose
  "#64748b", // Slate
] as const;

interface ChartContainerProps {
  title: string;
  subtitle?: string;
  loading?: boolean;
  error?: string | null;
  isEmpty?: boolean;
  emptyMessage?: string;
  actionSlot?: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * Shared accessible container for all Analytics charts with loading skeletons,
 * error banners, empty states, and consistent EndowIT OS card chrome.
 */
export function ChartContainer({
  title,
  subtitle,
  loading = false,
  error = null,
  isEmpty = false,
  emptyMessage = "No records available for the selected filters.",
  actionSlot,
  children,
}: ChartContainerProps) {
  return (
    <Card className="flex flex-col">
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-sm font-semibold text-slate-900">{title}</CardTitle>
          {subtitle ? <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p> : null}
        </div>
        {actionSlot}
      </CardHeader>
      <CardContent className="flex-1">
        {loading ? (
          <div className="space-y-3 py-4" aria-busy="true" aria-label={`Loading ${title}`}>
            <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200" />
            <div className="h-44 w-full animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        ) : isEmpty ? (
          <div className="flex min-h-[180px] flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
            <BarChart3 className="mb-2 h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-600">{emptyMessage}</p>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
