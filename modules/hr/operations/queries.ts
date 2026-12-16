import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getISTTodayISO } from "@/lib/utils/date";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listEmployeeOptions } from "@/modules/hr/employees/queries";
import type { BankAccountOption } from "@/modules/hr/payroll/queries";

export interface ReimbursementRow {
  id: string;
  claim_number: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  branch_id: string;
  claim_date: string;
  category: string;
  title: string;
  description: string | null;
  amount_inr: number;
  status: string;
  payroll_batch_id: string | null;
  journal_entry_id: string | null;
  paid_at: string | null;
}

export interface PerformanceCycleRow {
  id: string;
  code: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
}

export interface PerformanceReviewRow {
  id: string;
  cycle_id: string;
  cycle_name: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  profile_id: string | null;
  goals_summary: string;
  achievements: string | null;
  rating_score: number;
  rating_band: string;
  recommended_increment_pct: number;
  reviewer_comments: string | null;
  status: string;
  acknowledged_at: string | null;
  created_at: string;
}

/** Fetch employee reimbursement claims, bank accounts, and approval capability. */
export async function listReimbursementsData() {
  const actor = await requireAnyPermission(["hr.reimbursements.approve", "hr.reimbursements.manage"]);
  const supabase = await createClient();

  const canApprove = hasPermission(actor, "hr.reimbursements.approve");

  const [employees, myEmpRes, claimsRes, bankRes] = await Promise.all([
    canApprove || hasPermission(actor, "hr.employees.view")
      ? listEmployeeOptions()
      : Promise.resolve([]),
    supabase
      .from("employees")
      .select("id, employee_code, full_name, branch_id")
      .eq("profile_id", actor.id)
      .maybeSingle(),
    supabase
      .from("employee_reimbursements")
      .select("*")
      .order("claim_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200),
    canApprove
      ? supabase
          .from("bank_cash_accounts")
          .select("id, name, account_kind, bank_name, branch_id, current_balance_inr")
          .eq("is_active", true)
          .order("account_kind", { ascending: true })
          .order("name", { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);

  const empMap = new Map(employees.map((e) => [e.id, e]));
  if (myEmpRes.data) {
    empMap.set(myEmpRes.data.id, {
      id: myEmpRes.data.id,
      employee_code: myEmpRes.data.employee_code,
      full_name: myEmpRes.data.full_name ?? myEmpRes.data.employee_code,
      branch_id: myEmpRes.data.branch_id,
      department_id: null,
      shift_id: null,
      base_salary_inr: 0,
      status: "active",
      profile_id: actor.id,
    });
  }

  const claims: ReimbursementRow[] = (claimsRes.data ?? []).map((c) => {
    const emp = empMap.get(c.employee_id);
    return {
      id: c.id,
      claim_number: c.claim_number,
      employee_id: c.employee_id,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? "Employee",
      branch_id: c.branch_id,
      claim_date: c.claim_date,
      category: c.category,
      title: c.title,
      description: c.description,
      amount_inr: Number(c.amount_inr),
      status: c.status,
      payroll_batch_id: c.payroll_batch_id,
      journal_entry_id: c.journal_entry_id,
      paid_at: c.paid_at,
    };
  });

  return {
    employees,
    myEmployee: myEmpRes.data
      ? {
          id: myEmpRes.data.id as string,
          employee_code: myEmpRes.data.employee_code as string,
          full_name:
            (myEmpRes.data.full_name as string | null) ?? (myEmpRes.data.employee_code as string),
        }
      : null,
    claims,
    bankAccounts: (bankRes.data ?? []).map((b) => ({
      ...b,
      current_balance_inr: Number(b.current_balance_inr),
    })) as BankAccountOption[],
    canApprove,
    canSubmit: canApprove || hasPermission(actor, "hr.reimbursements.manage"),
  };
}

/** Fetch performance appraisal cycles and employee reviews. */
export async function listPerformanceData() {
  const actor = await requireAnyPermission(["hr.performance.view", "hr.performance.manage"]);
  const supabase = await createClient();

  const [cyclesRes, revRes, employees] = await Promise.all([
    supabase
      .from("performance_cycles")
      .select("*")
      .order("start_date", { ascending: false }),
    supabase
      .from("performance_reviews")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    listEmployeeOptions(),
  ]);

  const cycleMap = new Map((cyclesRes.data ?? []).map((c) => [c.id, c.name]));
  const empMap = new Map(employees.map((e) => [e.id, e]));

  const reviews: PerformanceReviewRow[] = (revRes.data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    return {
      id: r.id,
      cycle_id: r.cycle_id,
      cycle_name: cycleMap.get(r.cycle_id) ?? "Cycle",
      employee_id: r.employee_id,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? "Employee",
      profile_id: emp?.profile_id ?? null,
      goals_summary: r.goals_summary,
      achievements: r.achievements,
      rating_score: Number(r.rating_score),
      rating_band: r.rating_band,
      recommended_increment_pct: Number(r.recommended_increment_pct),
      reviewer_comments: r.reviewer_comments,
      status: r.status,
      acknowledged_at: r.acknowledged_at,
      created_at: r.created_at,
    };
  });

  return {
    actorId: actor.id,
    cycles: (cyclesRes.data ?? []) as PerformanceCycleRow[],
    reviews,
    employees,
    canManage: hasPermission(actor, "hr.performance.manage"),
  };
}

/** Fetch aggregated HR, attendance, payroll, and attrition analytics scoped by RBAC & branch RLS. */
export async function getHrAnalyticsData() {
  const actor = await requireAnyPermission([
    "hr.analytics.view",
    "hr.employees.view",
    "hr.payroll.view",
    "hr.attendance.self",
    "hr.leave.apply",
    "hr.reimbursements.manage",
    "hr:read",
  ]);
  const supabase = await createClient();
  const currentMonth = getISTTodayISO().slice(0, 7);

  const canViewDirectory =
    hasPermission(actor, "hr.employees.view") || hasPermission(actor, "hr:read");
  const canViewPayroll =
    hasPermission(actor, "hr.payroll.view") || hasPermission(actor, "hr:payroll_read");
  const canViewSalary = hasPermission(actor, "hr.salary.view");

  const [branches, deptRes, empRes, leaveRes, reimbRes, batchRes, advRes, attRes, revRes] =
    await Promise.all([
      listAccessibleBranches(),
      supabase.from("departments").select("id, name"),
      supabase
        .from("employees")
        .select("id, branch_id, department_id, department, status, base_salary_inr")
        .limit(500),
      supabase
        .from("leave_requests")
        .select("id, status")
        .eq("status", "pending"),
      supabase
        .from("employee_reimbursements")
        .select("id, amount_inr, status")
        .in("status", ["pending", "approved"]),
      canViewPayroll
        ? supabase
            .from("payroll_batches")
            .select("id, month_year, status, total_gross_inr, total_net_pay_inr")
            .in("status", ["approved", "paid"])
            .order("month_year", { ascending: false })
            .limit(12)
        : Promise.resolve({ data: [] }),
      canViewSalary
        ? supabase
            .from("salary_advances")
            .select("id, balance_inr, status")
            .in("status", ["approved", "partially_recovered"])
        : Promise.resolve({ data: [] }),
      supabase
        .from("hr_monthly_attendance_v")
        .select("present_days, half_days, absent_days, leave_days, late_days, total_overtime_minutes")
        .eq("month_year", currentMonth),
      hasPermission(actor, "hr.performance.view")
        ? supabase.from("performance_reviews").select("rating_score")
        : Promise.resolve({ data: [] }),
    ]);

  const deptMap = new Map((deptRes.data ?? []).map((d) => [d.id, d.name]));
  const employees = empRes.data ?? [];

  const activeCount = employees.filter((e) => e.status === "active").length;
  const probationCount = employees.filter((e) => e.status === "probation").length;
  const onLeaveCount = employees.filter((e) => e.status === "on_leave").length;

  const deptBreakdownMap = new Map<string, { department: string; headcount: number; payrollCtc: number }>();
  for (const emp of employees) {
    if (["resigned", "terminated"].includes(emp.status)) continue;
    const label = emp.department_id
      ? (deptMap.get(emp.department_id) ?? emp.department)
      : emp.department;
    const prev = deptBreakdownMap.get(label) ?? { department: label, headcount: 0, payrollCtc: 0 };
    prev.headcount += 1;
    if (canViewSalary || canViewPayroll) {
      prev.payrollCtc += Number(emp.base_salary_inr ?? 0);
    }
    deptBreakdownMap.set(label, prev);
  }

  const latestPayrollGross = (batchRes.data ?? [])[0]?.total_gross_inr
    ? Number((batchRes.data ?? [])[0].total_gross_inr)
    : 0;
  const openAdvanceBalance = (advRes.data ?? []).reduce(
    (sum, a) => sum + Number(a.balance_inr ?? 0),
    0
  );
  const pendingReimbAmount = (reimbRes.data ?? []).reduce(
    (sum, r) => sum + Number(r.amount_inr ?? 0),
    0
  );
  const ratings = (revRes.data ?? []).map((r) => Number(r.rating_score));
  const avgRating =
    ratings.length > 0
      ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100
      : null;

  const attSummary = (attRes.data ?? []).reduce(
    (acc, row) => ({
      present: acc.present + Number(row.present_days ?? 0),
      absent: acc.absent + Number(row.absent_days ?? 0),
      late: acc.late + Number(row.late_days ?? 0),
      overtimeHours: acc.overtimeHours + Number(row.total_overtime_minutes ?? 0) / 60,
    }),
    { present: 0, absent: 0, late: 0, overtimeHours: 0 }
  );

  return {
    currentMonth,
    branchCount: branches.length,
    canViewDirectory,
    canViewPayroll,
    canViewSalary,
    kpis: {
      activeCount,
      probationCount,
      onLeaveCount,
      pendingLeaveRequests: (leaveRes.data ?? []).length,
      pendingReimbursementsCount: (reimbRes.data ?? []).length,
      pendingReimbursementsInr: pendingReimbAmount,
      latestPayrollGrossInr: canViewPayroll ? latestPayrollGross : null,
      openAdvanceBalanceInr: canViewSalary ? openAdvanceBalance : null,
      avgRating,
    },
    departmentBreakdown: Array.from(deptBreakdownMap.values()),
    attendanceThisMonth: attSummary,
    recentBatches: (batchRes.data ?? []).slice(0, 6).map((b) => ({
      id: b.id as string,
      month_year: b.month_year as string,
      status: b.status as string,
      total_gross_inr: Number(b.total_gross_inr),
      total_net_pay_inr: Number(b.total_net_pay_inr),
    })),
  };
}
