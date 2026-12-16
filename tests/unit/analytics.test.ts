import * as React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AnalyticsAreaChart,
  AnalyticsBarChart,
  AnalyticsDonutChart,
  AnalyticsFunnelChart,
  AnalyticsHorizontalBarChart,
  AnalyticsLineChart,
  AnalyticsPieChart,
} from "@/components/analytics/charts/AnalyticsCharts";
import { ChartContainer } from "@/components/analytics/charts/ChartContainer";
import {
  ANALYTICS_DATE_PRESETS,
  analyticsFilterSchema,
  buildKpiComparison,
  normalizeFilterUuid,
  resolveAnalyticsRange,
} from "@/modules/analytics/filters";

describe("Analytics Date Ranges, Comparisons & Filter Validations", () => {
  // 2026-12-16 14:00:00 IST == 2026-12-16T08:30:00.000Z
  const fixedNow = new Date("2026-12-16T08:30:00.000Z");

  it("resolves all 9 IST date presets and previous-period comparisons accurately", () => {
    expect(ANALYTICS_DATE_PRESETS).toHaveLength(9);

    const today = resolveAnalyticsRange({ preset: "today" }, fixedNow);
    expect(today.isValid).toBe(true);
    expect(today.fromDate).toBe("2026-12-16");
    expect(today.toDate).toBe("2026-12-16");
    expect(today.prevFromDate).toBe("2026-12-15");
    expect(today.prevToDate).toBe("2026-12-15");
    expect(today.startIso).toBe("2026-12-16T00:00:00+05:30");

    const yesterday = resolveAnalyticsRange({ preset: "yesterday" }, fixedNow);
    expect(yesterday.fromDate).toBe("2026-12-15");
    expect(yesterday.prevFromDate).toBe("2026-12-14");

    const last7 = resolveAnalyticsRange({ preset: "last_7_days" }, fixedNow);
    expect(last7.fromDate).toBe("2026-12-10");
    expect(last7.toDate).toBe("2026-12-16");
    expect(last7.prevFromDate).toBe("2026-12-03");
    expect(last7.prevToDate).toBe("2026-12-09");

    const last30 = resolveAnalyticsRange({ preset: "last_30_days" }, fixedNow);
    expect(last30.fromDate).toBe("2026-11-17");
    expect(last30.toDate).toBe("2026-12-16");
    expect(last30.prevFromDate).toBe("2026-10-18");
    expect(last30.prevToDate).toBe("2026-11-16");

    const thisMonth = resolveAnalyticsRange({ preset: "this_month" }, fixedNow);
    expect(thisMonth.fromDate).toBe("2026-12-01");
    expect(thisMonth.toDate).toBe("2026-12-16");
    expect(thisMonth.prevFromDate).toBe("2026-11-01");
    expect(thisMonth.prevToDate).toBe("2026-11-30");

    const lastMonth = resolveAnalyticsRange({ preset: "last_month" }, fixedNow);
    expect(lastMonth.fromDate).toBe("2026-11-01");
    expect(lastMonth.toDate).toBe("2026-11-30");
    expect(lastMonth.prevFromDate).toBe("2026-10-01");
    expect(lastMonth.prevToDate).toBe("2026-10-31");

    const thisQuarter = resolveAnalyticsRange({ preset: "this_quarter" }, fixedNow);
    expect(thisQuarter.fromDate).toBe("2026-10-01");
    expect(thisQuarter.toDate).toBe("2026-12-16");
    expect(thisQuarter.prevFromDate).toBe("2026-07-01");
    expect(thisQuarter.prevToDate).toBe("2026-09-30");

    const thisYear = resolveAnalyticsRange({ preset: "this_year" }, fixedNow);
    expect(thisYear.fromDate).toBe("2026-01-01");
    expect(thisYear.toDate).toBe("2026-12-16");
    expect(thisYear.prevFromDate).toBe("2025-01-01");
    expect(thisYear.prevToDate).toBe("2025-12-31");

    const custom = resolveAnalyticsRange(
      { preset: "custom", from: "2026-12-05", to: "2026-12-10" },
      fixedNow
    );
    expect(custom.isValid).toBe(true);
    expect(custom.prevFromDate).toBe("2026-11-29");
    expect(custom.prevToDate).toBe("2026-12-04");
  });

  it("rejects reversed or impossible custom dates gracefully without crashing", () => {
    const reversed = resolveAnalyticsRange(
      { preset: "custom", from: "2026-12-20", to: "2026-12-10" },
      fixedNow
    );
    expect(reversed.isValid).toBe(false);
    expect(reversed.validationError).toContain("Invalid custom date range");

    const impossible = resolveAnalyticsRange(
      { preset: "custom", from: "2026-02-30", to: "2026-03-05" },
      fixedNow
    );
    expect(impossible.isValid).toBe(false);
  });

  it("computes percentage changes, directions, and unavailable states accurately", () => {
    expect(buildKpiComparison(120, 100)).toEqual({
      current: 120,
      previous: 100,
      delta: 20,
      pctChange: 20,
      trend: "up",
    });

    expect(buildKpiComparison(80, 100)).toEqual({
      current: 80,
      previous: 100,
      delta: -20,
      pctChange: -20,
      trend: "down",
    });

    expect(buildKpiComparison(50, 0).pctChange).toBe(100);
    expect(buildKpiComparison(null, 50).trend).toBe("unavailable");
  });

  it("validates filter schemas and UUID normalizers safely", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(normalizeFilterUuid(id)).toBe(id);
    expect(normalizeFilterUuid("all")).toBeNull();
    expect(normalizeFilterUuid("not-a-uuid")).toBeNull();

    expect(
      analyticsFilterSchema.safeParse({
        preset: "this_quarter",
        branchId: id,
        courseId: "all",
      }).success
    ).toBe(true);
  });
});

describe("Reusable Analytics Charts & States", () => {
  it("renders empty, loading, and error states inside ChartContainer", () => {
    const { rerender } = render(
      React.createElement(
        ChartContainer,
        { title: "Test Chart", isEmpty: true, emptyMessage: "No records yet" },
        React.createElement("div", null, "Body")
      )
    );
    expect(screen.getByText("No records yet")).toBeTruthy();

    rerender(
      React.createElement(
        ChartContainer,
        { title: "Test Chart", error: "Query failed cleanly" },
        React.createElement("div", null, "Body")
      )
    );
    expect(screen.getByRole("alert").textContent).toContain("Query failed cleanly");

    rerender(
      React.createElement(
        ChartContainer,
        { title: "Test Chart", loading: true },
        React.createElement("div", null, "Body")
      )
    );
    expect(screen.getByLabelText("Loading Test Chart")).toBeTruthy();
  });

  it("renders Line, Area, Bar, HorizontalBar, Pie, Donut, and Funnel charts", () => {
    const tsData = [
      { label: "2026-12-15", leads: 10, admissions: 3 },
      { label: "2026-12-16", leads: 15, admissions: 5 },
    ];
    const slices = [
      { label: "Meta Ads", value: 18, hint: "6 enrolled" },
      { label: "Website", value: 7, hint: "2 enrolled" },
    ];

    const { container } = render(
      React.createElement(
        "div",
        null,
        React.createElement(AnalyticsLineChart, {
          data: tsData,
          series: [{ key: "leads", label: "Leads" }],
        }),
        React.createElement(AnalyticsAreaChart, {
          data: tsData,
          series: [{ key: "admissions", label: "Admissions" }],
        }),
        React.createElement(AnalyticsBarChart, { data: slices }),
        React.createElement(AnalyticsHorizontalBarChart, { data: slices }),
        React.createElement(AnalyticsPieChart, { data: slices }),
        React.createElement(AnalyticsDonutChart, { data: slices, centerLabel: "Total" }),
        React.createElement(AnalyticsFunnelChart, {
          steps: [
            { stageKey: "new_lead", label: "New Lead", count: 25 },
            { stageKey: "enrolled", label: "Enrolled", count: 8 },
          ],
        })
      )
    );

    expect(container.querySelectorAll("svg").length).toBeGreaterThanOrEqual(5);
    expect(screen.getByText("New Lead")).toBeTruthy();
    expect(screen.getByText("Enrolled")).toBeTruthy();
  });
});
