"use client";

import Link from "next/link";
import {
  Building2,
  Calendar,
  CalendarCheck,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Receipt,
  TrendingUp,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface HrAnalyticsClientProps {
  mode: "overview" | "analytics";
  currentMonth: string;
  branchCount: number;
  canViewDirectory: boolean;
  canViewPayroll: boolean;
  canViewSalary: boolean;
  kpis: {
    activeCount: number;
    probationCount: number;
    onLeaveCount: number;
    pendingLeaveRequests: number;
    pendingReimbursementsCount: number;
    pendingReimbursementsInr: number;
    latestPayrollGrossInr: number | null;
    openAdvanceBalanceInr: number | null;
    avgRating: number | null;
  };
  departmentBreakdown: Array<{
    department: string;
    headcount: number;
    payrollCtc: number;
  }>;
  attendanceThisMonth: {
    present: number;
    absent: number;
    late: number;
    overtimeHours: number;
  };
  recentBatches: Array<{
    id: string;
    month_year: string;
    status: string;
    total_gross_inr: number;
    total_net_pay_inr: number;
  }>;
}

export function HrAnalyticsClient({
  mode,
  currentMonth,
  branchCount,
  canViewDirectory,
  canViewPayroll,
  canViewSalary,
  kpis,
  departmentBreakdown,
  attendanceThisMonth,
  recentBatches,
}: HrAnalyticsClientProps) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === "overview" ? "HR & Payroll Workspace" : "HR & Workforce Analytics"}
        description={
          mode === "overview"
            ? `People operations, IST attendance, leave tracking, and Finance-integrated payroll across ${branchCount} branch(es).`
            : `Live headcount, attendance punctuality, payroll cost distribution, and appraisal metrics (${currentMonth}).`
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Active Staff Headcount
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">{kpis.activeCount}</p>
            <p className="text-xs text-slate-500">
              {kpis.probationCount} probation · {kpis.onLeaveCount} on leave
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Pending Approvals
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">{kpis.pendingLeaveRequests}</p>
            <p className="text-xs text-slate-500">
              Leave requests · {kpis.pendingReimbursementsCount} reimbursements (
              <CurrencyText value={kpis.pendingReimbursementsInr} />)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Latest Posted Payroll
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">
              {kpis.latestPayrollGrossInr === null ? (
                "Restricted"
              ) : (
                <CurrencyText value={kpis.latestPayrollGrossInr} />
              )}
            </p>
            <p className="text-xs text-slate-500">
              {kpis.openAdvanceBalanceInr !== null ? (
                <>
                  Open Advances: <CurrencyText value={kpis.openAdvanceBalanceInr} />
                </>
              ) : (
                "Double-entry GL integrated"
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-slate-500">
              Attendance & Appraisals ({currentMonth})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">
              {attendanceThisMonth.present} <span className="text-sm font-normal text-slate-500">present days</span>
            </p>
            <p className="text-xs text-slate-500">
              {attendanceThisMonth.late} late · {attendanceThisMonth.overtimeHours.toFixed(1)}h OT
              {kpis.avgRating !== null ? ` · Avg ${kpis.avgRating}/5` : ""}
            </p>
          </CardContent>
        </Card>
      </div>

      {mode === "overview" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {canViewDirectory && (
            <Link
              href="/hr/employees"
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
            >
              <Users className="h-5 w-5 text-slate-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Employees</p>
                <p className="text-xs text-slate-500">Profiles & private vault</p>
              </div>
            </Link>
          )}
          <Link
            href="/hr/attendance"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
          >
            <CalendarCheck className="h-5 w-5 text-slate-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Attendance</p>
              <p className="text-xs text-slate-500">IST clock-in & monthly log</p>
            </div>
          </Link>
          <Link
            href="/hr/leave"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
          >
            <Calendar className="h-5 w-5 text-slate-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Leave Management</p>
              <p className="text-xs text-slate-500">Balances & approvals</p>
            </div>
          </Link>
          {canViewPayroll ? (
            <Link
              href="/hr/payroll"
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-5 w-5 text-slate-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Payroll Runs</p>
                <p className="text-xs text-slate-500">Generate, accrue & disburse</p>
              </div>
            </Link>
          ) : (
            <Link
              href="/hr/payslips"
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
            >
              <Receipt className="h-5 w-5 text-slate-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-slate-900">My Payslips</p>
                <p className="text-xs text-slate-500">Monthly salary slips</p>
              </div>
            </Link>
          )}
          <Link
            href="/hr/organization"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
          >
            <Building2 className="h-5 w-5 text-slate-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Org & Shifts</p>
              <p className="text-xs text-slate-500">Departments & designations</p>
            </div>
          </Link>
          {canViewSalary && (
            <Link
              href="/hr/salary"
              className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
            >
              <CreditCard className="h-5 w-5 text-slate-700" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-slate-900">Salary & Advances</p>
                <p className="text-xs text-slate-500">CTC templates & loans</p>
              </div>
            </Link>
          )}
          <Link
            href="/hr/reimbursements"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
          >
            <FileText className="h-5 w-5 text-slate-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Reimbursements</p>
              <p className="text-xs text-slate-500">Expense claims & GL payouts</p>
            </div>
          </Link>
          <Link
            href="/hr/analytics"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-300 hover:bg-slate-50"
          >
            <TrendingUp className="h-5 w-5 text-slate-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-slate-900">HR Analytics</p>
              <p className="text-xs text-slate-500">Department cost & attendance</p>
            </div>
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Department-Wise Workforce Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            {departmentBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500">No active employees assigned yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-sm">
                {departmentBreakdown.map((row) => (
                  <div key={row.department} className="flex items-center justify-between py-2.5">
                    <div>
                      <p className="font-medium text-slate-900">{row.department}</p>
                      <p className="text-xs text-slate-500">{row.headcount} employee(s)</p>
                    </div>
                    {(canViewSalary || canViewPayroll) && (
                      <div className="text-right font-medium text-slate-900">
                        <CurrencyText value={row.payrollCtc} />
                        <p className="text-xs font-normal text-slate-500">Monthly Base CTC</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent Posted Payroll Cycles</CardTitle>
          </CardHeader>
          <CardContent>
            {!canViewPayroll ? (
              <p className="text-sm text-slate-500">Payroll batch trends require payroll view permission.</p>
            ) : recentBatches.length === 0 ? (
              <p className="text-sm text-slate-500">No approved or paid payroll batches recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-sm">
                {recentBatches.map((batch) => (
                  <div key={batch.id} className="flex items-center justify-between py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-medium text-slate-900">{batch.month_year}</span>
                      <StatusBadge status={batch.status} />
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-slate-900">
                        <CurrencyText value={batch.total_net_pay_inr} />
                      </p>
                      <p className="text-xs text-slate-500">
                        Gross: <CurrencyText value={batch.total_gross_inr} />
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
