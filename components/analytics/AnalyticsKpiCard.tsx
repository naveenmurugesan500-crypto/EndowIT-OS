"use client";

import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Minus, ShieldAlert } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatINR } from "@/lib/utils/currency";
import type { KpiComparison } from "@/modules/analytics/filters";

interface AnalyticsKpiCardProps {
  title: string;
  comparison: KpiComparison;
  comparisonLabel: string;
  format?: "number" | "currency" | "percent";
  inverseTrendGood?: boolean;
  icon?: React.ReactNode;
}

export function AnalyticsKpiCard({
  title,
  comparison,
  comparisonLabel,
  format = "number",
  inverseTrendGood = false,
  icon,
}: AnalyticsKpiCardProps) {
  const formatVal = (val: number | null) => {
    if (val === null) return "Data Unavailable";
    if (format === "currency") return formatINR(val);
    if (format === "percent") return `${val}%`;
    return new Intl.NumberFormat("en-IN").format(val);
  };

  if (comparison.trend === "unavailable" || comparison.current === null) {
    return (
      <Card className="border-slate-200 bg-slate-50/50">
        <CardHeader className="pb-1.5">
          <CardTitle className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{title}</span>
            {icon ?? <ShieldAlert className="h-4 w-4 text-slate-400" />}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm font-semibold text-slate-500">Data Unavailable</div>
          <p className="mt-1 text-[11px] text-slate-400">
            Insufficient permission or unrecorded source metrics
          </p>
        </CardContent>
      </Card>
    );
  }

  const isUp = comparison.trend === "up";
  const isDown = comparison.trend === "down";
  const positiveColor = inverseTrendGood
    ? isDown
      ? "text-emerald-700 bg-emerald-50"
      : isUp
        ? "text-rose-700 bg-rose-50"
        : "text-slate-600 bg-slate-100"
    : isUp
      ? "text-emerald-700 bg-emerald-50"
      : isDown
        ? "text-rose-700 bg-rose-50"
        : "text-slate-600 bg-slate-100";

  return (
    <Card className="border-slate-200">
      <CardHeader className="pb-1.5">
        <CardTitle className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>{title}</span>
          {icon}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          {formatVal(comparison.current)}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-semibold ${positiveColor}`}>
            {isUp ? (
              <ArrowUpRight className="h-3 w-3" />
            ) : isDown ? (
              <ArrowDownRight className="h-3 w-3" />
            ) : (
              <Minus className="h-3 w-3" />
            )}
            {comparison.pctChange !== null ? `${comparison.pctChange > 0 ? "+" : ""}${comparison.pctChange}%` : "0%"}
          </span>
          <span className="text-slate-500">
            {comparisonLabel} ({formatVal(comparison.previous)})
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
