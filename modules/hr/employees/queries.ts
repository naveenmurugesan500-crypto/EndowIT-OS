import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission, requireAuth } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches, type BranchOption } from "@/modules/academics/branches/queries";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import { getISTTodayISO } from "@/lib/utils/date";
import { maskBankAccount, maskPan } from "@/modules/hr/utils";
import { maskAadhaarDisplay, maskEmailAddress } from "@/lib/security/pii-crypto";

export interface DepartmentRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  head_employee_id: string | null;
}

export interface DesignationRow {
  id: string;
  code: string;
  title: string;
  department_id: string | null;
  department_name: string | null;
  level_grade: string | null;
  is_active: boolean;
}

export interface WorkShiftRow {
  id: string;
  code: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  grace_late_minutes: number;
  early_exit_grace_minutes: number;
  weekly_off_days: number[];
  is_active: boolean;
}

export interface HolidayRow {
  id: string;
  branch_id: string | null;
  branch_name: string | null;
  holiday_date: string;
  name: string;
  is_optional: boolean;
  is_active: boolean;
}

export interface LeaveTypeRow {
  id: string;
  code: string;
  name: string;
  annual_quota_days: number;
  is_paid: boolean;
  carry_forward_max: number;
}

export interface EmployeeListRow {
  id: string;
  employee_code: string;
  profile_id: string | null;
  branch_id: string | null;
  branch_name: string | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  department: string;
  department_id: string | null;
  department_name: string | null;
  designation: string;
  designation_id: string | null;
  shift_id: string | null;
  shift_name: string | null;
  joining_date: string;
  employment_type: string;
  status: string;
  base_salary_inr: number | null;
  pan_masked: string | null;
  bank_account_last4: string | null;
}

export interface EmployeeOption {
  id: string;
  employee_code: string;
  full_name: string;
  branch_id: string | null;
  department_id: string | null;
  shift_id: string | null;
  base_salary_inr: number;
  status: string;
  profile_id: string | null;
}

export interface LinkableProfileOption {
  id: string;
  full_name: string;
  email: string;
}

export interface EmployeeDocumentRow {
  id: string;
  employee_id: string;
  doc_type: string;
  title: string;
  mime_type: string;
  file_size_bytes: number;
  created_at: string;
}

export interface EmployeeLeaveBalanceRow {
  id: string;
  leave_type_id: string;
  leave_type_code: string;
  leave_type_name: string;
  is_paid: boolean;
  year: number;
  allocated_days: number;
  used_days: number;
  remaining_days: number;
}

/** Fetch departments, designations, shifts, holidays, leave types, and accessible branches. */
export async function listOrganizationSetup(): Promise<{
  departments: DepartmentRow[];
  designations: DesignationRow[];
  shifts: WorkShiftRow[];
  holidays: HolidayRow[];
  leaveTypes: LeaveTypeRow[];
  branches: BranchOption[];
  canManageOrg: boolean;
}> {
  const actor = await requireAnyPermission([
    "hr.organization.view",
    "hr.employees.view",
    "hr.leave.view",
    "hr.attendance.view",
    "hr:read",
  ]);
  const supabase = await createClient();

  const [deptRes, desigRes, shiftRes, holRes, ltRes, branches] = await Promise.all([
    supabase
      .from("departments")
      .select("id, code, name, description, is_active, head_employee_id")
      .order("name", { ascending: true }),
    supabase
      .from("designations")
      .select("id, code, title, department_id, level_grade, is_active")
      .order("title", { ascending: true }),
    supabase
      .from("work_shifts")
      .select(
        "id, code, name, start_time, end_time, break_minutes, grace_late_minutes, early_exit_grace_minutes, weekly_off_days, is_active"
      )
      .order("name", { ascending: true }),
    supabase
      .from("hr_holidays")
      .select("id, branch_id, holiday_date, name, is_optional, is_active")
      .eq("is_active", true)
      .order("holiday_date", { ascending: true }),
    supabase
      .from("leave_types")
      .select("id, code, name, annual_quota_days, is_paid, carry_forward_max")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    listAccessibleBranches(),
  ]);

  const deptMap = new Map((deptRes.data ?? []).map((d) => [d.id, d.name]));
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  return {
    departments: (deptRes.data ?? []) as DepartmentRow[],
    designations: (desigRes.data ?? []).map((d) => ({
      ...d,
      department_name: d.department_id ? (deptMap.get(d.department_id) ?? null) : null,
    })) as DesignationRow[],
    shifts: (shiftRes.data ?? []) as WorkShiftRow[],
    holidays: (holRes.data ?? []).map((h) => ({
      ...h,
      branch_name: h.branch_id ? (branchMap.get(h.branch_id) ?? "Branch") : "All Branches",
    })) as HolidayRow[],
    leaveTypes: (ltRes.data ?? []).map((lt) => ({
      ...lt,
      annual_quota_days: Number(lt.annual_quota_days),
      carry_forward_max: Number(lt.carry_forward_max),
    })) as LeaveTypeRow[],
    branches,
    canManageOrg: hasPermission(actor, "hr.organization.manage"),
  };
}

/** Fetch lightweight active employee options for selectors across HR screens. */
export async function listEmployeeOptions(branchId?: string): Promise<EmployeeOption[]> {
  await requireAuth();
  const supabase = await createClient();
  let query = supabase
    .from("employees")
    .select(
      "id, employee_code, full_name, branch_id, department_id, shift_id, base_salary_inr, status, profile_id"
    )
    .in("status", ["active", "probation", "on_leave"])
    .order("employee_code", { ascending: true })
    .limit(500);

  if (branchId) {
    query = query.eq("branch_id", branchId);
  }

  const { data } = await query;
  return (data ?? []).map((row) => ({
    id: row.id,
    employee_code: row.employee_code,
    full_name: row.full_name ?? row.employee_code,
    branch_id: row.branch_id,
    department_id: row.department_id,
    shift_id: row.shift_id,
    base_salary_inr: Number(row.base_salary_inr ?? 0),
    status: row.status,
    profile_id: row.profile_id,
  }));
}

/** Fetch active user profiles eligible to be linked to an employee record. */
export async function listLinkableUserProfiles(): Promise<LinkableProfileOption[]> {
  await requireAnyPermission(["hr.employees.manage", "hr:create"]);
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .eq("is_active", true)
    .order("full_name", { ascending: true })
    .limit(200);
  return (data ?? []) as LinkableProfileOption[];
}

/** Fetch filtered employee directory with strict sensitive-field redaction and branch RLS. */
export async function listEmployees(filters?: {
  branchId?: string;
  departmentId?: string;
  status?: string;
  search?: string;
}): Promise<{
  employees: EmployeeListRow[];
  canManageEmployees: boolean;
  canViewSensitive: boolean;
}> {
  const actor = await requireAnyPermission(["hr.employees.view", "hr:read"]);
  const supabase = await createClient();

  const canManageEmployees =
    hasPermission(actor, "hr.employees.manage") || hasPermission(actor, "hr:create");
  const canViewSensitive = hasPermission(actor, "hr.employees.sensitive");
  const canViewSalary = hasPermission(actor, "hr.salary.view");

  let query = supabase
    .from("employees")
    .select(
      "id, employee_code, profile_id, branch_id, full_name, email, phone, department, department_id, designation, designation_id, shift_id, joining_date, employment_type, status, base_salary_inr, pan_masked, bank_account_last4"
    )
    .order("employee_code", { ascending: true })
    .limit(250);

  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.departmentId) query = query.eq("department_id", filters.departmentId);
  if (filters?.status) query = query.eq("status", filters.status);

  const search = sanitizePostgrestSearch(filters?.search ?? "");
  if (search) {
    query = query.or(
      `full_name.ilike.%${search}%,employee_code.ilike.%${search}%,designation.ilike.%${search}%,email.ilike.%${search}%`
    );
  }

  const [empRes, deptRes, shiftRes, branches] = await Promise.all([
    query,
    supabase.from("departments").select("id, name"),
    supabase.from("work_shifts").select("id, name"),
    listAccessibleBranches(),
  ]);

  const deptMap = new Map((deptRes.data ?? []).map((d) => [d.id, d.name]));
  const shiftMap = new Map((shiftRes.data ?? []).map((s) => [s.id, s.name]));
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  const employees: EmployeeListRow[] = (empRes.data ?? []).map((row) => {
    const isSelf = row.profile_id === actor.id;
    const allowSensitive = canViewSensitive || isSelf;
    return {
      id: row.id,
      employee_code: row.employee_code,
      profile_id: row.profile_id,
      branch_id: row.branch_id,
      branch_name: row.branch_id ? (branchMap.get(row.branch_id) ?? null) : null,
      full_name: row.full_name ?? row.employee_code,
      email: row.email,
      phone: row.phone,
      department: row.department,
      department_id: row.department_id,
      department_name: row.department_id ? (deptMap.get(row.department_id) ?? row.department) : row.department,
      designation: row.designation,
      designation_id: row.designation_id,
      shift_id: row.shift_id,
      shift_name: row.shift_id ? (shiftMap.get(row.shift_id) ?? null) : null,
      joining_date: row.joining_date,
      employment_type: row.employment_type,
      status: row.status,
      base_salary_inr: canViewSalary || isSelf ? Number(row.base_salary_inr ?? 0) : null,
      pan_masked: allowSensitive ? maskPan(row.pan_masked, true) : maskPan(row.pan_masked, false),
      bank_account_last4: allowSensitive
        ? row.bank_account_last4
        : maskBankAccount(row.bank_account_last4, false),
    };
  });

  return { employees, canManageEmployees, canViewSensitive };
}

/** Fetch single employee profile, documents, leave balances, salary structure, and reviews. */
export async function getEmployeeDetail(employeeId: string) {
  const actor = await requireAuth();
  const supabase = await createClient();

  const { data: emp, error } = await supabase
    .from("employees")
    .select("*")
    .eq("id", employeeId)
    .single();

  if (error || !emp) {
    return null;
  }

  const isSelf = emp.profile_id === actor.id;
  if (!isSelf && !hasPermission(actor, "hr.employees.view") && !hasPermission(actor, "hr:read")) {
    return null;
  }

  const allowSensitive = isSelf || hasPermission(actor, "hr.employees.sensitive");
  const allowSalary = isSelf || hasPermission(actor, "hr.salary.view");
  const allowPerf = isSelf || hasPermission(actor, "hr.performance.view");
  const currentYear = Number(getISTTodayISO().slice(0, 4));

  const [docsRes, balRes, ltRes, ssRes, revRes, deptRes, shiftRes, branches, allDepts, allDesigs, allShifts, piiRes, payslipRunsRes] =
    await Promise.all([
      supabase
        .from("employee_documents")
        .select("id, employee_id, doc_type, title, mime_type, file_size_bytes, created_at")
        .eq("employee_id", employeeId)
        .order("created_at", { ascending: false }),
      supabase
        .from("leave_balances")
        .select("id, leave_type_id, year, allocated_days, used_days, remaining_days")
        .eq("employee_id", employeeId)
        .eq("year", currentYear),
      supabase.from("leave_types").select("id, code, name, is_paid"),
      allowSalary
        ? supabase
            .from("salary_structures")
            .select("*")
            .eq("employee_id", employeeId)
            .eq("is_active", true)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      allowPerf
        ? supabase
            .from("performance_reviews")
            .select("id, rating_score, rating_band, recommended_increment_pct, goals_summary, status, created_at")
            .eq("employee_id", employeeId)
            .order("created_at", { ascending: false })
            .limit(5)
        : Promise.resolve({ data: [] }),
      supabase.from("departments").select("id, name"),
      supabase.from("work_shifts").select("id, name"),
      listAccessibleBranches(),
      supabase.from("departments").select("id, code, name").eq("is_active", true).order("name"),
      supabase.from("designations").select("id, title").eq("is_active", true).order("title"),
      supabase.from("work_shifts").select("id, name").eq("is_active", true).order("name"),
      allowSensitive
        ? supabase
            .from("employee_sensitive_pii")
            .select("aadhaar_encrypted, bank_account_encrypted")
            .eq("employee_id", employeeId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      isSelf || hasPermission(actor, "hr.payroll.view") || hasPermission(actor, "hr:payroll_read")
        ? supabase
            .from("payroll_runs")
            .select("id, payslip_number, month_year, basic_inr, allowances_inr, deductions_inr, net_pay_inr, status, paid_on")
            .eq("employee_id", employeeId)
            .in("status", ["approved", "paid", "reversed"])
            .order("month_year", { ascending: false })
            .limit(24)
        : Promise.resolve({ data: [] }),
    ]);

  const payslipRunIds = (payslipRunsRes.data ?? []).map((p) => p.id);
  const { data: emailLogsData } =
    payslipRunIds.length > 0
      ? await supabase
          .from("document_email_logs")
          .select("id, document_id, status, recipient_email, sent_at, error_message, attempts")
          .eq("document_type", "payslip")
          .in("document_id", payslipRunIds)
      : { data: [] };

  const emailLogMap = new Map((emailLogsData ?? []).map((l) => [l.document_id, l]));

  const ltMap = new Map((ltRes.data ?? []).map((lt) => [lt.id, lt]));
  const deptMap = new Map((deptRes.data ?? []).map((d) => [d.id, d.name]));
  const shiftMap = new Map((shiftRes.data ?? []).map((s) => [s.id, s.name]));
  const branchMap = new Map(branches.map((b) => [b.id, b.name]));

  const leaveBalances: EmployeeLeaveBalanceRow[] = (balRes.data ?? []).map((b) => {
    const lt = ltMap.get(b.leave_type_id);
    return {
      id: b.id,
      leave_type_id: b.leave_type_id,
      leave_type_code: lt?.code ?? "leave",
      leave_type_name: lt?.name ?? "Leave",
      is_paid: lt?.is_paid ?? true,
      year: b.year,
      allocated_days: Number(b.allocated_days),
      used_days: Number(b.used_days),
      remaining_days: Number(b.remaining_days),
    };
  });

  return {
    employee: {
      id: emp.id as string,
      employee_code: emp.employee_code as string,
      profile_id: (emp.profile_id as string | null) ?? null,
      branch_id: (emp.branch_id as string | null) ?? null,
      branch_name: emp.branch_id ? (branchMap.get(emp.branch_id) ?? null) : null,
      full_name: (emp.full_name as string | null) ?? (emp.employee_code as string),
      email: (emp.email as string | null) ?? null,
      personal_email: allowSensitive
        ? ((emp.personal_email as string | null) ?? null)
        : maskEmailAddress(emp.personal_email as string | null),
      phone: (emp.phone as string | null) ?? null,
      department: emp.department as string,
      department_id: (emp.department_id as string | null) ?? null,
      department_name: emp.department_id
        ? (deptMap.get(emp.department_id) ?? (emp.department as string))
        : (emp.department as string),
      designation: emp.designation as string,
      designation_id: (emp.designation_id as string | null) ?? null,
      reporting_manager_id: (emp.reporting_manager_id as string | null) ?? null,
      shift_id: (emp.shift_id as string | null) ?? null,
      shift_name: emp.shift_id ? (shiftMap.get(emp.shift_id) ?? null) : null,
      joining_date: emp.joining_date as string,
      exit_date: (emp.exit_date as string | null) ?? null,
      employment_type: emp.employment_type as string,
      status: emp.status as string,
      city: (emp.city as string | null) ?? null,
      date_of_birth: allowSensitive ? ((emp.date_of_birth as string | null) ?? null) : null,
      gender: allowSensitive ? ((emp.gender as string | null) ?? null) : null,
      address: allowSensitive ? ((emp.address as string | null) ?? null) : null,
      emergency_contact_name: allowSensitive
        ? ((emp.emergency_contact_name as string | null) ?? null)
        : null,
      emergency_contact_phone: allowSensitive
        ? ((emp.emergency_contact_phone as string | null) ?? null)
        : null,
      emergency_contact_relation: allowSensitive
        ? ((emp.emergency_contact_relation as string | null) ?? null)
        : null,
      pan_masked: allowSensitive
        ? (emp.pan_masked as string | null)
        : maskPan(emp.pan_masked, false),
      bank_name: allowSensitive ? ((emp.bank_name as string | null) ?? null) : null,
      bank_account_last4: allowSensitive
        ? ((emp.bank_account_last4 as string | null) ?? null)
        : maskBankAccount(emp.bank_account_last4, false),
      ifsc_code: allowSensitive ? ((emp.ifsc_code as string | null) ?? null) : null,
      uan_number: allowSensitive ? ((emp.uan_number as string | null) ?? null) : null,
      aadhaar_last4: allowSensitive ? ((emp.aadhaar_last4 as string | null) ?? null) : null,
      aadhaar_masked: maskAadhaarDisplay(emp.aadhaar_last4 as string | null),
      has_encrypted_aadhaar: Boolean(piiRes.data?.aadhaar_encrypted),
      has_encrypted_bank_account: Boolean(piiRes.data?.bank_account_encrypted),
      base_salary_inr: allowSalary ? Number(emp.base_salary_inr ?? 0) : null,
    },
    payslips: (payslipRunsRes.data ?? []).map((p) => {
      const eLog = emailLogMap.get(p.id);
      return {
        id: p.id as string,
        payslip_number: (p.payslip_number as string | null) ?? `SLIP-${p.month_year}`,
        month_year: p.month_year as string,
        gross_inr: Number(p.basic_inr ?? 0) + Number(p.allowances_inr ?? 0),
        deductions_inr: Number(p.deductions_inr ?? 0),
        net_pay_inr: Number(p.net_pay_inr ?? 0),
        status: p.status as string,
        paid_on: (p.paid_on as string | null) ?? null,
        email_log_id: eLog?.id ?? null,
        email_status: eLog?.status ?? null,
        email_sent_at: eLog?.sent_at ?? null,
        email_error: eLog?.error_message ?? null,
        recipient_email: allowSensitive ? (eLog?.recipient_email ?? null) : null,
      };
    }),
    editOptions: {
      branches,
      departments: (allDepts.data ?? []) as Array<{ id: string; code: string; name: string }>,
      designations: (allDesigs.data ?? []) as Array<{ id: string; title: string }>,
      shifts: (allShifts.data ?? []) as Array<{ id: string; name: string }>,
    },
    documents: (docsRes.data ?? []) as EmployeeDocumentRow[],
    leaveBalances,
    salaryStructure: ssRes.data
      ? {
          id: ssRes.data.id as string,
          effective_from: ssRes.data.effective_from as string,
          basic_inr: Number(ssRes.data.basic_inr),
          hra_inr: Number(ssRes.data.hra_inr),
          conveyance_inr: Number(ssRes.data.conveyance_inr),
          special_allowance_inr: Number(ssRes.data.special_allowance_inr),
          pf_employee_inr: Number(ssRes.data.pf_employee_inr),
          pt_inr: Number(ssRes.data.pt_inr),
          tds_inr: Number(ssRes.data.tds_inr),
          other_deductions_inr: Number(ssRes.data.other_deductions_inr),
          gross_salary_inr: Number(ssRes.data.gross_salary_inr),
          total_deductions_inr: Number(ssRes.data.total_deductions_inr),
          net_salary_inr: Number(ssRes.data.net_salary_inr),
        }
      : null,
    reviews: (revRes.data ?? []).map((r) => ({
      ...r,
      rating_score: Number(r.rating_score),
      recommended_increment_pct: Number(r.recommended_increment_pct),
    })),
    canManageEmployees:
      hasPermission(actor, "hr.employees.manage") || hasPermission(actor, "hr:update"),
    allowSensitive,
    allowSalary,
    allowPerf,
  };
}
