import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { getISTTodayISO } from "@/lib/utils/date";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listEmployeeOptions } from "@/modules/hr/employees/queries";

export interface AttendanceLogRow {
  id: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  branch_name: string | null;
  attendance_date: string;
  check_in: string | null;
  check_out: string | null;
  status: string;
  working_minutes: number;
  late_minutes: number;
  early_departure_minutes: number;
  overtime_minutes: number;
  notes: string | null;
}

export interface MonthlyAttendanceSummaryRow {
  employee_id: string;
  employee_code: string;
  employee_name: string;
  month_year: string;
  present_days: number;
  half_days: number;
  absent_days: number;
  leave_days: number;
  late_days: number;
  total_working_minutes: number;
  total_overtime_minutes: number;
}

export interface LeaveRequestRow {
  id: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  branch_id: string | null;
  leave_type: string;
  leave_type_name: string;
  start_date: string;
  end_date: string;
  days_count: number;
  is_paid: boolean;
  reason: string;
  status: string;
  review_notes: string | null;
  created_at: string;
}

export interface LeaveBalanceViewRow {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_code: string;
  leave_type_name: string;
  is_paid: boolean;
  year: number;
  allocated_days: number;
  used_days: number;
  remaining_days: number;
}

/** Fetch daily staff attendance, monthly report summary, and self clock-in state. */
export async function listAttendanceData(filters?: {
  date?: string;
  monthYear?: string;
  branchId?: string;
}) {
  const actor = await requireAnyPermission(["hr.attendance.view", "hr.attendance.self", "hr:read"]);
  const supabase = await createClient();

  const todayIst = getISTTodayISO();
  const targetDate = filters?.date || todayIst;
  const targetMonth = filters?.monthYear || todayIst.slice(0, 7);

  const canViewAll =
    hasPermission(actor, "hr.attendance.view") || hasPermission(actor, "hr:read");
  const canManage =
    hasPermission(actor, "hr.attendance.manage") || hasPermission(actor, "hr:update");
  const canSelfClock = hasPermission(actor, "hr.attendance.self");

  const [branches, employees, myEmpRes, logsRes, monthlyRes] = await Promise.all([
    listAccessibleBranches(),
    canViewAll ? listEmployeeOptions(filters?.branchId) : Promise.resolve([]),
    supabase
      .from("employees")
      .select("id, employee_code, full_name, branch_id, shift_id")
      .eq("profile_id", actor.id)
      .maybeSingle(),
    supabase
      .from("staff_attendance")
      .select(
        "id, employee_id, branch_id, attendance_date, check_in, check_out, status, working_minutes, late_minutes, early_departure_minutes, overtime_minutes, notes"
      )
      .eq("attendance_date", targetDate)
      .order("check_in", { ascending: true }),
    supabase
      .from("hr_monthly_attendance_v")
      .select("*")
      .eq("month_year", targetMonth)
      .order("employee_code", { ascending: true }),
  ]);

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));
  const empMap = new Map(employees.map((e) => [e.id, e]));
  if (myEmpRes.data) {
    empMap.set(myEmpRes.data.id, {
      id: myEmpRes.data.id,
      employee_code: myEmpRes.data.employee_code,
      full_name: myEmpRes.data.full_name ?? myEmpRes.data.employee_code,
      branch_id: myEmpRes.data.branch_id,
      department_id: null,
      shift_id: myEmpRes.data.shift_id,
      base_salary_inr: 0,
      status: "active",
      profile_id: actor.id,
    });
  }

  const logs: AttendanceLogRow[] = (logsRes.data ?? [])
    .filter((row) => !filters?.branchId || row.branch_id === filters.branchId)
    .map((row) => {
      const emp = empMap.get(row.employee_id);
      return {
        id: row.id,
        employee_id: row.employee_id,
        employee_code: emp?.employee_code ?? "EMP",
        employee_name: emp?.full_name ?? "Staff Member",
        branch_name: row.branch_id ? (branchMap.get(row.branch_id) ?? null) : null,
        attendance_date: row.attendance_date,
        check_in: row.check_in,
        check_out: row.check_out,
        status: row.status,
        working_minutes: Number(row.working_minutes ?? 0),
        late_minutes: Number(row.late_minutes ?? 0),
        early_departure_minutes: Number(row.early_departure_minutes ?? 0),
        overtime_minutes: Number(row.overtime_minutes ?? 0),
        notes: row.notes,
      };
    });

  const monthlySummary: MonthlyAttendanceSummaryRow[] = (monthlyRes.data ?? [])
    .filter((row) => !filters?.branchId || row.branch_id === filters.branchId)
    .map((row) => ({
      employee_id: row.employee_id,
      employee_code: row.employee_code,
      employee_name: row.employee_name ?? row.employee_code,
      month_year: row.month_year,
      present_days: Number(row.present_days ?? 0),
      half_days: Number(row.half_days ?? 0),
      absent_days: Number(row.absent_days ?? 0),
      leave_days: Number(row.leave_days ?? 0),
      late_days: Number(row.late_days ?? 0),
      total_working_minutes: Number(row.total_working_minutes ?? 0),
      total_overtime_minutes: Number(row.total_overtime_minutes ?? 0),
    }));

  const myTodayLog = myEmpRes.data
    ? logs.find((l) => l.employee_id === myEmpRes.data?.id) ?? null
    : null;

  return {
    targetDate,
    targetMonth,
    branches,
    employees,
    myEmployee: myEmpRes.data
      ? {
          id: myEmpRes.data.id as string,
          employee_code: myEmpRes.data.employee_code as string,
          full_name: (myEmpRes.data.full_name as string | null) ?? (myEmpRes.data.employee_code as string),
        }
      : null,
    myTodayLog,
    logs,
    monthlySummary,
    canManage,
    canSelfClock,
    canExport: hasPermission(actor, "hr.reports.export") || hasPermission(actor, "hr:export"),
  };
}

/** Fetch leave applications, annual quotas, and leave types for current user & branch. */
export async function listLeaveData() {
  const actor = await requireAnyPermission(["hr.leave.view", "hr.leave.apply", "hr:read"]);
  const supabase = await createClient();

  const canViewAll =
    hasPermission(actor, "hr.leave.view") || hasPermission(actor, "hr:read");
  const canApprove =
    hasPermission(actor, "hr.leave.approve") || hasPermission(actor, "hr:approve");
  const canApply = hasPermission(actor, "hr.leave.apply");
  const currentYear = Number(getISTTodayISO().slice(0, 4));

  const [employees, ltRes, reqRes, balRes, myEmpRes] = await Promise.all([
    canViewAll ? listEmployeeOptions() : Promise.resolve([]),
    supabase
      .from("leave_types")
      .select("id, code, name, annual_quota_days, is_paid")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("leave_requests")
      .select(
        "id, employee_id, branch_id, leave_type, leave_type_id, start_date, end_date, days_count, is_paid, reason, status, review_notes, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("leave_balances")
      .select("id, employee_id, leave_type_id, year, allocated_days, used_days, remaining_days")
      .eq("year", currentYear),
    supabase
      .from("employees")
      .select("id, employee_code, full_name, branch_id")
      .eq("profile_id", actor.id)
      .maybeSingle(),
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

  const ltMap = new Map((ltRes.data ?? []).map((lt) => [lt.id, lt]));

  const requests: LeaveRequestRow[] = (reqRes.data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    const lt = r.leave_type_id ? ltMap.get(r.leave_type_id) : undefined;
    return {
      id: r.id,
      employee_id: r.employee_id,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? "Employee",
      branch_id: r.branch_id,
      leave_type: r.leave_type,
      leave_type_name: lt?.name ?? r.leave_type,
      start_date: r.start_date,
      end_date: r.end_date,
      days_count: Number(r.days_count ?? 1),
      is_paid: Boolean(r.is_paid),
      reason: r.reason,
      status: r.status,
      review_notes: r.review_notes,
      created_at: r.created_at,
    };
  });

  const balances: LeaveBalanceViewRow[] = (balRes.data ?? []).map((b) => {
    const emp = empMap.get(b.employee_id);
    const lt = ltMap.get(b.leave_type_id);
    return {
      id: b.id,
      employee_id: b.employee_id,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? "Employee",
      leave_type_name: lt?.name ?? "Leave",
      is_paid: lt?.is_paid ?? true,
      year: b.year,
      allocated_days: Number(b.allocated_days),
      used_days: Number(b.used_days),
      remaining_days: Number(b.remaining_days),
    };
  });

  return {
    employees,
    myEmployee: myEmpRes.data
      ? {
          id: myEmpRes.data.id as string,
          employee_code: myEmpRes.data.employee_code as string,
          full_name: (myEmpRes.data.full_name as string | null) ?? (myEmpRes.data.employee_code as string),
        }
      : null,
    leaveTypes: (ltRes.data ?? []).map((lt) => ({
      ...lt,
      annual_quota_days: Number(lt.annual_quota_days),
    })),
    requests,
    balances,
    canApprove,
    canApply: canApply || canApprove,
  };
}
