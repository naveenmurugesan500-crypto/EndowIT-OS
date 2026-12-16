"use client";

import * as React from "react";
import { AlertCircle } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AnalyticsFilterBar } from "@/components/analytics/AnalyticsFilterBar";
import {
  AnalyticsBarChart,
  AnalyticsDonutChart,
  AnalyticsHorizontalBarChart,
  AnalyticsLineChart,
} from "@/components/analytics/charts/AnalyticsCharts";
import { ChartContainer } from "@/components/analytics/charts/ChartContainer";
import type { AcademicsAnalyticsData } from "@/modules/analytics/queries";

export function AcademicsAnalyticsClient({
  data,
  tabsAccess,
}: {
  data: AcademicsAnalyticsData;
  tabsAccess: {
    overview: boolean;
    crm: boolean;
    academics: boolean;
    marketing: boolean;
  };
}) {
  const { range, filters, selected, summary, errorMessage } = data;

  const statusSlices = [
    { label: "Active Students", value: summary.activeStudents, color: "#2563eb" },
    { label: "Completed", value: summary.completedStudents, color: "#10b981" },
    { label: "Dropped", value: summary.droppedStudents, color: "#e11d48" },
  ];

  return (
    <div>
      <PageHeader
        title="Academics & Student Outcomes Analytics"
        description={`Admissions, batch capacity utilization, attendance, assessments & certificates (${range.fromDate} to ${range.toDate} IST)`}
      />

      <AnalyticsFilterBar
        basePath="/analytics/academics"
        preset={range.preset}
        fromDate={range.fromDate}
        toDate={range.toDate}
        filters={filters}
        selected={selected}
        showCampaignAndSource={false}
        tabsAccess={tabsAccess}
      />

      {errorMessage ? (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      {/* Academics KPI Strip */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Student Strength &amp; Admissions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">{summary.totalStudents} Total</div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.newAdmissions} new admissions · {summary.activeStudents} active ·{" "}
              {summary.completedStudents} completed
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Attendance Rate</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-900">
              {summary.attendancePct !== null ? `${summary.attendancePct}%` : "Data Unavailable"}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.attendanceTotalMarked} attendance records marked
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Assessment Performance</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">
              {summary.assessmentAvgPct !== null ? `${summary.assessmentAvgPct}% Avg` : "Data Unavailable"}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.assessmentGradedCount} graded ·{" "}
              {summary.assessmentPassRatePct !== null
                ? `${summary.assessmentPassRatePct}% pass rate`
                : "No graded submissions"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-xs font-medium text-slate-500">Course Completion &amp; Certificates</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-700">
              {summary.courseCompletionRatePct}%
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {summary.certificatesIssued} certificates issued
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartContainer
          title="Enrollment Trend"
          subtitle="Confirmed course enrollments over time"
          isEmpty={data.enrollmentTrends.length === 0}
          emptyMessage="No enrollments recorded during this period."
        >
          <AnalyticsLineChart
            data={data.enrollmentTrends.map((t) => ({ label: t.date, enrollments: t.enrollments }))}
            series={[{ key: "enrollments", label: "Enrollments", color: "#2563eb" }]}
          />
        </ChartContainer>

        <ChartContainer
          title="Student Status Distribution"
          isEmpty={summary.totalStudents === 0}
          emptyMessage="No student records match the selected filters."
        >
          <AnalyticsDonutChart centerLabel="Students" data={statusSlices} />
        </ChartContainer>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartContainer
          title="Students Enrolled by Course"
          isEmpty={data.byCourse.length === 0}
          emptyMessage="No course enrollment distribution available."
        >
          <AnalyticsBarChart
            data={data.byCourse.slice(0, 8).map((c) => ({
              label: c.course,
              value: c.students,
              hint: `${c.active} active`,
            }))}
          />
        </ChartContainer>

        <ChartContainer
          title="Batch Seat Occupancy (%)"
          isEmpty={data.batchOccupancy.length === 0}
          emptyMessage="No batches found for the selected branch/course."
        >
          <AnalyticsHorizontalBarChart
            valueFormatter={(v) => `${v}%`}
            data={data.batchOccupancy.slice(0, 8).map((b) => ({
              label: `${b.batchCode} (${b.courseTitle})`,
              value: b.occupancyPct,
              hint: `${b.activeEnrolled}/${b.capacity} seats`,
            }))}
          />
        </ChartContainer>
      </div>

      {/* Batch Occupancy Detailed Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-semibold">Batch Capacity &amp; Occupancy Details</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {data.batchOccupancy.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">No batch records available.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-medium">Batch</th>
                  <th className="py-2 font-medium">Course</th>
                  <th className="py-2 font-medium">Branch</th>
                  <th className="py-2 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Enrolled</th>
                  <th className="py-2 text-right font-medium">Capacity</th>
                  <th className="py-2 text-right font-medium">Occupancy %</th>
                </tr>
              </thead>
              <tbody>
                {data.batchOccupancy.map((b) => (
                  <tr key={b.batchCode} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 font-semibold text-slate-900">
                      {b.batchCode} · {b.batchName}
                    </td>
                    <td className="py-2 text-slate-700">{b.courseTitle}</td>
                    <td className="py-2 text-slate-600">{b.branchName}</td>
                    <td className="py-2">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="py-2 text-right font-medium">{b.activeEnrolled}</td>
                    <td className="py-2 text-right">{b.capacity}</td>
                    <td className="py-2 text-right font-semibold text-blue-800">
                      {b.occupancyPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
