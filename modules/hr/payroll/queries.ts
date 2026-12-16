import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listAccessibleBranches } from "@/modules/academics/branches/queries";
import { listEmployeeOptions } from "@/modules/hr/employees/queries";

export interface SalaryStructureRow {
  id: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  branch_id: string;
  branch_name: string | null;
  effective_from: string;
  basic_inr: number;
  hra_inr: number;
  conveyance_inr: number;
  special_allowance_inr: number;
  pf_employee_inr: number;
  pt_inr: number;
  tds_inr: number;
  other_deductions_inr: number;
  gross_salary_inr: number;
  total_deductions_inr: number;
  net_salary_inr: number;
}

export interface SalaryAdvanceRow {
  id: string;
  advance_number: string;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  branch_id: string;
  request_date: string;
  amount_inr: number;
  recovered_inr: number;
  balance_inr: number;
  monthly_installment_inr: number;
  reason: string;
  status: string;
  journal_entry_id: string | null;
}

export interface BankAccountOption {
  id: string;
  name: string;
  account_kind: string;
  bank_name: string | null;
  branch_id: string;
  current_balance_inr: number;
}

export interface PayrollBatchRow {
  id: string;
  batch_number: string;
  branch_id: string;
  branch_name: string | null;
  month_year: string;
  status: string;
  employee_count: number;
  total_gross_inr: number;
  total_deductions_inr: number;
  total_net_pay_inr: number;
  accrual_journal_entry_id: string | null;
  payout_journal_entry_id: string | null;
  reversal_journal_entry_id: string | null;
  paid_on: string | null;
  payment_reference: string | null;
  notes: string | null;
  reversal_reason: string | null;
  created_at: string;
}

export interface PayrollRunRow {
  id: string;
  payroll_batch_id: string | null;
  batch_number: string | null;
  payslip_number: string | null;
  employee_id: string;
  employee_code: string;
  employee_name: string;
  department: string;
  designation: string;
  pan_masked: string | null;
  bank_account_last4: string | null;
  branch_id: string | null;
  branch_name: string | null;
  month_year: string;
  working_days: number;
  paid_days: number;
  lop_days: number;
  basic_inr: number;
  hra_inr: number;
  other_allowances_inr: number;
  incentives_inr: number;
  overtime_pay_inr: number;
  reimbursements_inr: number;
  allowances_inr: number;
  lop_deduction_inr: number;
  pf_deduction_inr: number;
  pt_deduction_inr: number;
  tds_deduction_inr: number;
  advance_deduction_inr: number;
  other_deductions_inr: number;
  deductions_inr: number;
  net_pay_inr: number;
  status: string;
  paid_on: string | null;
  payment_reference: string | null;
  email_log_id?: string | null;
  email_status?: string | null;
  email_sent_at?: string | null;
  email_error?: string | null;
  recipient_email?: string | null;
}

/** Fetch active salary structures, salary advances, and disbursement bank accounts. */
export async function listSalaryAndAdvancesData() {
  const actor = await requireAnyPermission(["hr.salary.view", "hr:payroll_read"]);
  const supabase = await createClient();

  const [branches, employees, ssRes, advRes, bankRes] = await Promise.all([
    listAccessibleBranches(),
    listEmployeeOptions(),
    supabase
      .from("salary_structures")
      .select("*")
      .eq("is_active", true)
      .order("updated_at", { ascending: false }),
    supabase
      .from("salary_advances")
      .select("*")
      .order("request_date", { ascending: false })
      .limit(200),
    supabase
      .from("bank_cash_accounts")
      .select("id, name, account_kind, bank_name, branch_id, current_balance_inr")
      .eq("is_active", true)
      .order("account_kind", { ascending: true })
      .order("name", { ascending: true }),
  ]);

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));
  const empMap = new Map(employees.map((e) => [e.id, e]));

  const structures: SalaryStructureRow[] = (ssRes.data ?? []).map((s) => {
    const emp = empMap.get(s.employee_id);
    return {
      id: s.id,
      employee_id: s.employee_id,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? "Employee",
      branch_id: s.branch_id,
      branch_name: branchMap.get(s.branch_id) ?? null,
      effective_from: s.effective_from,
      basic_inr: Number(s.basic_inr),
      hra_inr: Number(s.hra_inr),
      conveyance_inr: Number(s.conveyance_inr),
      special_allowance_inr: Number(s.special_allowance_inr),
      pf_employee_inr: Number(s.pf_employee_inr),
      pt_inr: Number(s.pt_inr),
      tds_inr: Number(s.tds_inr),
      other_deductions_inr: Number(s.other_deductions_inr),
      gross_salary_inr: Number(s.gross_salary_inr),
      total_deductions_inr: Number(s.total_deductions_inr),
      net_salary_inr: Number(s.net_salary_inr),
    };
  });

  const advances: SalaryAdvanceRow[] = (advRes.data ?? []).map((a) => {
    const emp = empMap.get(a.employee_id);
    return {
      id: a.id,
      advance_number: a.advance_number,
      employee_id: a.employee_id,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? "Employee",
      branch_id: a.branch_id,
      request_date: a.request_date,
      amount_inr: Number(a.amount_inr),
      recovered_inr: Number(a.recovered_inr),
      balance_inr: Number(a.balance_inr),
      monthly_installment_inr: Number(a.monthly_installment_inr),
      reason: a.reason,
      status: a.status,
      journal_entry_id: a.journal_entry_id,
    };
  });

  return {
    branches,
    employees,
    structures,
    advances,
    bankAccounts: (bankRes.data ?? []).map((b) => ({
      ...b,
      current_balance_inr: Number(b.current_balance_inr),
    })) as BankAccountOption[],
    canManageSalary: hasPermission(actor, "hr.salary.manage"),
    canApproveDisbursement:
      hasPermission(actor, "hr.salary.manage") || hasPermission(actor, "hr.payroll.approve"),
  };
}

/** Fetch monthly payroll batches, payslip lines, branches, and bank accounts. */
export async function listPayrollData(filters?: { branchId?: string; monthYear?: string }) {
  const actor = await requireAnyPermission(["hr.payroll.view", "hr:payroll_read"]);
  const supabase = await createClient();

  let batchQuery = supabase
    .from("payroll_batches")
    .select("*")
    .order("month_year", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(60);

  if (filters?.branchId) batchQuery = batchQuery.eq("branch_id", filters.branchId);
  if (filters?.monthYear) batchQuery = batchQuery.eq("month_year", filters.monthYear);

  let runQuery = supabase
    .from("payroll_runs")
    .select("*")
    .order("month_year", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);

  if (filters?.branchId) runQuery = runQuery.eq("branch_id", filters.branchId);
  if (filters?.monthYear) runQuery = runQuery.eq("month_year", filters.monthYear);

  const [branches, batchRes, runRes, empRes, bankRes] = await Promise.all([
    listAccessibleBranches(),
    batchQuery,
    runQuery,
    supabase
      .from("employees")
      .select("id, employee_code, full_name, department, designation, pan_masked, bank_account_last4"),
    supabase
      .from("bank_cash_accounts")
      .select("id, name, account_kind, bank_name, branch_id, current_balance_inr")
      .eq("is_active", true)
      .order("account_kind", { ascending: true })
      .order("name", { ascending: true }),
  ]);

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));
  const empMap = new Map((empRes.data ?? []).map((e) => [e.id, e]));

  const batches: PayrollBatchRow[] = (batchRes.data ?? []).map((b) => ({
    id: b.id,
    batch_number: b.batch_number,
    branch_id: b.branch_id,
    branch_name: branchMap.get(b.branch_id) ?? null,
    month_year: b.month_year,
    status: b.status,
    employee_count: Number(b.employee_count),
    total_gross_inr: Number(b.total_gross_inr),
    total_deductions_inr: Number(b.total_deductions_inr),
    total_net_pay_inr: Number(b.total_net_pay_inr),
    accrual_journal_entry_id: b.accrual_journal_entry_id,
    payout_journal_entry_id: b.payout_journal_entry_id,
    reversal_journal_entry_id: b.reversal_journal_entry_id,
    paid_on: b.paid_on,
    payment_reference: b.payment_reference,
    notes: b.notes,
    reversal_reason: b.reversal_reason,
    created_at: b.created_at,
  }));

  const batchMap = new Map(batches.map((b) => [b.id, b.batch_number]));

  const runs: PayrollRunRow[] = (runRes.data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    return {
      id: r.id,
      payroll_batch_id: r.payroll_batch_id,
      batch_number: r.payroll_batch_id ? (batchMap.get(r.payroll_batch_id) ?? null) : null,
      payslip_number: r.payslip_number,
      employee_id: r.employee_id,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? emp?.employee_code ?? "Employee",
      department: emp?.department ?? "general",
      designation: emp?.designation ?? "Staff",
      pan_masked: emp?.pan_masked ?? null,
      bank_account_last4: emp?.bank_account_last4 ?? null,
      branch_id: r.branch_id,
      branch_name: r.branch_id ? (branchMap.get(r.branch_id) ?? null) : null,
      month_year: r.month_year,
      working_days: Number(r.working_days ?? 30),
      paid_days: Number(r.paid_days ?? 30),
      lop_days: Number(r.lop_days ?? 0),
      basic_inr: Number(r.basic_inr),
      hra_inr: Number(r.hra_inr ?? 0),
      other_allowances_inr: Number(r.other_allowances_inr ?? 0),
      incentives_inr: Number(r.incentives_inr ?? 0),
      overtime_pay_inr: Number(r.overtime_pay_inr ?? 0),
      reimbursements_inr: Number(r.reimbursements_inr ?? 0),
      allowances_inr: Number(r.allowances_inr),
      lop_deduction_inr: Number(r.lop_deduction_inr ?? 0),
      pf_deduction_inr: Number(r.pf_deduction_inr ?? 0),
      pt_deduction_inr: Number(r.pt_deduction_inr ?? 0),
      tds_deduction_inr: Number(r.tds_deduction_inr ?? 0),
      advance_deduction_inr: Number(r.advance_deduction_inr ?? 0),
      other_deductions_inr: Number(r.other_deductions_inr ?? 0),
      deductions_inr: Number(r.deductions_inr),
      net_pay_inr: Number(r.net_pay_inr),
      status: r.status,
      paid_on: r.paid_on,
      payment_reference: r.payment_reference,
    };
  });

  return {
    branches,
    batches,
    runs,
    bankAccounts: (bankRes.data ?? []).map((b) => ({
      ...b,
      current_balance_inr: Number(b.current_balance_inr),
    })) as BankAccountOption[],
    canManagePayroll:
      hasPermission(actor, "hr.payroll.manage") || hasPermission(actor, "hr:payroll_manage"),
    canApprovePayroll: hasPermission(actor, "hr.payroll.approve"),
    canReversePayroll: hasPermission(actor, "hr.payroll.reverse"),
    canExport: hasPermission(actor, "hr.reports.export") || hasPermission(actor, "hr:export"),
  };
}

/** Fetch employee payslips (branch-wide for HR/Accountant, own employee for self-service staff). */
export async function listPayslipsData() {
  const actor = await requireAnyPermission([
    "hr.payroll.view",
    "hr:payroll_read",
    "hr.attendance.self",
    "hr.leave.apply",
    "hr.reimbursements.manage",
  ]);
  const supabase = await createClient();

  const [branches, runRes, empRes, batchRes] = await Promise.all([
    listAccessibleBranches(),
    supabase
      .from("payroll_runs")
      .select("*")
      .in("status", ["approved", "paid", "reversed"])
      .order("month_year", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("employees")
      .select("id, employee_code, full_name, department, designation, pan_masked, bank_account_last4"),
    supabase.from("payroll_batches").select("id, batch_number"),
  ]);

  const branchMap = new Map(branches.map((b) => [b.id, b.name]));
  const empMap = new Map((empRes.data ?? []).map((e) => [e.id, e]));
  const batchMap = new Map((batchRes.data ?? []).map((b) => [b.id, b.batch_number]));
  const runIds = (runRes.data ?? []).map((r) => r.id);
  const { data: emailLogsData } =
    runIds.length > 0
      ? await supabase
          .from("document_email_logs")
          .select("id, document_id, status, sent_at, error_message, recipient_email")
          .eq("document_type", "payslip")
          .in("document_id", runIds)
      : { data: [] };
  const emailLogMap = new Map((emailLogsData ?? []).map((l) => [l.document_id, l]));

  const payslips: PayrollRunRow[] = (runRes.data ?? []).map((r) => {
    const emp = empMap.get(r.employee_id);
    const eLog = emailLogMap.get(r.id);
    return {
      id: r.id,
      payroll_batch_id: r.payroll_batch_id,
      batch_number: r.payroll_batch_id ? (batchMap.get(r.payroll_batch_id) ?? null) : null,
      payslip_number: r.payslip_number,
      employee_id: r.employee_id,
      employee_code: emp?.employee_code ?? "EMP",
      employee_name: emp?.full_name ?? emp?.employee_code ?? "Employee",
      department: emp?.department ?? "general",
      designation: emp?.designation ?? "Staff",
      pan_masked: emp?.pan_masked ?? null,
      bank_account_last4: emp?.bank_account_last4 ?? null,
      branch_id: r.branch_id,
      branch_name: r.branch_id ? (branchMap.get(r.branch_id) ?? null) : null,
      month_year: r.month_year,
      working_days: Number(r.working_days ?? 30),
      paid_days: Number(r.paid_days ?? 30),
      lop_days: Number(r.lop_days ?? 0),
      basic_inr: Number(r.basic_inr),
      hra_inr: Number(r.hra_inr ?? 0),
      other_allowances_inr: Number(r.other_allowances_inr ?? 0),
      incentives_inr: Number(r.incentives_inr ?? 0),
      overtime_pay_inr: Number(r.overtime_pay_inr ?? 0),
      reimbursements_inr: Number(r.reimbursements_inr ?? 0),
      allowances_inr: Number(r.allowances_inr),
      lop_deduction_inr: Number(r.lop_deduction_inr ?? 0),
      pf_deduction_inr: Number(r.pf_deduction_inr ?? 0),
      pt_deduction_inr: Number(r.pt_deduction_inr ?? 0),
      tds_deduction_inr: Number(r.tds_deduction_inr ?? 0),
      advance_deduction_inr: Number(r.advance_deduction_inr ?? 0),
      other_deductions_inr: Number(r.other_deductions_inr ?? 0),
      deductions_inr: Number(r.deductions_inr),
      net_pay_inr: Number(r.net_pay_inr),
      status: r.status,
      paid_on: r.paid_on,
      payment_reference: r.payment_reference,
      email_log_id: eLog?.id ?? null,
      email_status: eLog?.status ?? null,
      email_sent_at: eLog?.sent_at ?? null,
      email_error: eLog?.error_message ?? null,
      recipient_email: eLog?.recipient_email ?? null,
    };
  });

  return {
    payslips,
    canExport: hasPermission(actor, "hr.reports.export") || hasPermission(actor, "hr:export"),
  };
}
