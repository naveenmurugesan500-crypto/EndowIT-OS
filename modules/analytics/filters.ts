import { z } from "zod";
import { uuidSchema } from "@/lib/validations/common";

export const ANALYTICS_DATE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last_7_days", label: "Last 7 Days" },
  { key: "last_30_days", label: "Last 30 Days" },
  { key: "this_month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "this_quarter", label: "This Quarter" },
  { key: "this_year", label: "This Year" },
  { key: "custom", label: "Custom Range" },
] as const;

export type AnalyticsDatePreset = (typeof ANALYTICS_DATE_PRESETS)[number]["key"];

export const analyticsFilterSchema = z.object({
  preset: z
    .enum([
      "today",
      "yesterday",
      "last_7_days",
      "last_30_days",
      "this_month",
      "last_month",
      "this_quarter",
      "this_year",
      "custom",
    ])
    .default("last_30_days"),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  branchId: z.union([uuidSchema, z.literal("all"), z.literal("")]).optional(),
  courseId: z.union([uuidSchema, z.literal("all"), z.literal("")]).optional(),
  campaignId: z.union([uuidSchema, z.literal("all"), z.literal("")]).optional(),
  sourceId: z.union([uuidSchema, z.literal("all"), z.literal("")]).optional(),
});

export interface ResolvedAnalyticsRange {
  preset: AnalyticsDatePreset;
  isValid: boolean;
  validationError?: string;
  fromDate: string;
  toDate: string;
  startIso: string;
  endIso: string;
  prevFromDate: string;
  prevToDate: string;
  prevStartIso: string;
  prevEndIso: string;
  label: string;
  comparisonLabel: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseCalendarDate(yyyyMmDd: string): Date | null {
  if (!ISO_DATE_RE.test(yyyyMmDd)) return null;
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m! - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

function toIsoDate(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function addUtcDays(dt: Date, days: number): Date {
  return new Date(dt.getTime() + days * 86_400_000);
}

/**
 * Resolve Asia/Kolkata (`+05:30`) date boundaries and previous-period comparison range
 * for all 9 analytics filter presets + Custom Range validation.
 */
export function resolveAnalyticsRange(
  raw: { preset?: string; from?: string; to?: string },
  now: Date = new Date()
): ResolvedAnalyticsRange {
  // Compute current calendar date in Asia/Kolkata (+05:30)
  const istShifted = new Date(now.getTime() + 5.5 * 3600_000);
  const todayUtc = new Date(
    Date.UTC(
      istShifted.getUTCFullYear(),
      istShifted.getUTCMonth(),
      istShifted.getUTCDate()
    )
  );
  const year = todayUtc.getUTCFullYear();
  const month = todayUtc.getUTCMonth();

  const presetCandidate = raw.preset ?? "last_30_days";
  const validPreset = ANALYTICS_DATE_PRESETS.some((p) => p.key === presetCandidate)
    ? (presetCandidate as AnalyticsDatePreset)
    : "last_30_days";

  let fromDt = addUtcDays(todayUtc, -29);
  let toDt = todayUtc;
  let prevFromDt = addUtcDays(todayUtc, -59);
  let prevToDt = addUtcDays(todayUtc, -30);
  let label = "Last 30 Days";
  let comparisonLabel = "vs previous 30 days";

  if (validPreset === "today") {
    fromDt = todayUtc;
    toDt = todayUtc;
    prevFromDt = addUtcDays(todayUtc, -1);
    prevToDt = addUtcDays(todayUtc, -1);
    label = "Today";
    comparisonLabel = "vs yesterday";
  } else if (validPreset === "yesterday") {
    fromDt = addUtcDays(todayUtc, -1);
    toDt = addUtcDays(todayUtc, -1);
    prevFromDt = addUtcDays(todayUtc, -2);
    prevToDt = addUtcDays(todayUtc, -2);
    label = "Yesterday";
    comparisonLabel = "vs prior day";
  } else if (validPreset === "last_7_days") {
    fromDt = addUtcDays(todayUtc, -6);
    toDt = todayUtc;
    prevFromDt = addUtcDays(todayUtc, -13);
    prevToDt = addUtcDays(todayUtc, -7);
    label = "Last 7 Days";
    comparisonLabel = "vs prior 7 days";
  } else if (validPreset === "this_month") {
    fromDt = new Date(Date.UTC(year, month, 1));
    toDt = todayUtc;
    prevFromDt = new Date(Date.UTC(year, month - 1, 1));
    prevToDt = new Date(Date.UTC(year, month, 0));
    label = "This Month";
    comparisonLabel = "vs last month";
  } else if (validPreset === "last_month") {
    fromDt = new Date(Date.UTC(year, month - 1, 1));
    toDt = new Date(Date.UTC(year, month, 0));
    prevFromDt = new Date(Date.UTC(year, month - 2, 1));
    prevToDt = new Date(Date.UTC(year, month - 1, 0));
    label = "Last Month";
    comparisonLabel = "vs prior month";
  } else if (validPreset === "this_quarter") {
    const qStartMonth = Math.floor(month / 3) * 3;
    fromDt = new Date(Date.UTC(year, qStartMonth, 1));
    toDt = todayUtc;
    prevFromDt = new Date(Date.UTC(year, qStartMonth - 3, 1));
    prevToDt = new Date(Date.UTC(year, qStartMonth, 0));
    label = "This Quarter";
    comparisonLabel = "vs previous quarter";
  } else if (validPreset === "this_year") {
    fromDt = new Date(Date.UTC(year, 0, 1));
    toDt = todayUtc;
    prevFromDt = new Date(Date.UTC(year - 1, 0, 1));
    prevToDt = new Date(Date.UTC(year - 1, 11, 31));
    label = "This Year";
    comparisonLabel = "vs previous year";
  } else if (validPreset === "custom") {
    const parsedFrom = raw.from ? parseCalendarDate(raw.from) : null;
    const parsedTo = raw.to ? parseCalendarDate(raw.to) : null;

    if (!parsedFrom || !parsedTo || parsedFrom.getTime() > parsedTo.getTime()) {
      const fallbackStart = toIsoDate(fromDt);
      const fallbackEnd = toIsoDate(toDt);
      return {
        preset: "custom",
        isValid: false,
        validationError:
          "Invalid custom date range. Choose valid From and To dates with From <= To.",
        fromDate: raw.from || fallbackStart,
        toDate: raw.to || fallbackEnd,
        startIso: `${fallbackStart}T00:00:00+05:30`,
        endIso: `${fallbackEnd}T23:59:59+05:30`,
        prevFromDate: toIsoDate(prevFromDt),
        prevToDate: toIsoDate(prevToDt),
        prevStartIso: `${toIsoDate(prevFromDt)}T00:00:00+05:30`,
        prevEndIso: `${toIsoDate(prevToDt)}T23:59:59+05:30`,
        label: "Custom Range",
        comparisonLabel: "vs previous period",
      };
    }

    const spanDays = Math.max(
      1,
      Math.round((parsedTo.getTime() - parsedFrom.getTime()) / 86_400_000) + 1
    );
    fromDt = parsedFrom;
    toDt = parsedTo;
    prevToDt = addUtcDays(parsedFrom, -1);
    prevFromDt = addUtcDays(prevToDt, -(spanDays - 1));
    label = `${toIsoDate(fromDt)} to ${toIsoDate(toDt)}`;
    comparisonLabel = `vs prior ${spanDays} day(s)`;
  }

  const fromDate = toIsoDate(fromDt);
  const toDate = toIsoDate(toDt);
  const prevFromDate = toIsoDate(prevFromDt);
  const prevToDate = toIsoDate(prevToDt);

  return {
    preset: validPreset,
    isValid: true,
    fromDate,
    toDate,
    startIso: `${fromDate}T00:00:00+05:30`,
    endIso: `${toDate}T23:59:59+05:30`,
    prevFromDate,
    prevToDate,
    prevStartIso: `${prevFromDate}T00:00:00+05:30`,
    prevEndIso: `${prevToDate}T23:59:59+05:30`,
    label,
    comparisonLabel,
  };
}

export interface KpiComparison {
  current: number | null;
  previous: number | null;
  delta: number | null;
  pctChange: number | null;
  trend: "up" | "down" | "flat" | "unavailable";
}

export function buildKpiComparison(
  current: number | null | undefined,
  previous: number | null | undefined
): KpiComparison {
  if (current === null || current === undefined) {
    return {
      current: null,
      previous: null,
      delta: null,
      pctChange: null,
      trend: "unavailable",
    };
  }
  const currNum = Number(current);
  const prevNum = previous === null || previous === undefined ? 0 : Number(previous);
  const delta = Math.round((currNum - prevNum) * 100) / 100;

  let pctChange: number | null = 0;
  if (prevNum === 0) {
    pctChange = currNum === 0 ? 0 : 100;
  } else {
    pctChange = Math.round(((currNum - prevNum) / Math.abs(prevNum)) * 1000) / 10;
  }

  return {
    current: currNum,
    previous: prevNum,
    delta,
    pctChange,
    trend: delta > 0 ? "up" : delta < 0 ? "down" : "flat",
  };
}

export function normalizeFilterUuid(value: string | undefined): string | null {
  if (!value || value === "all" || value.trim() === "") return null;
  return uuidSchema.safeParse(value).success ? value : null;
}
