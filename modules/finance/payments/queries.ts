import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";

export interface PaymentAllocationView {
  id: string;
  invoice_id: string;
  invoice_number: string;
  allocated_inr: number;
}

export interface PaymentRecord {
  id: string;
  receipt_number: string;
  branch_id: string | null;
  branch_code: string;
  student_id: string | null;
  student_code: string;
  student_name: string;
  bank_account_id: string | null;
  bank_account_name: string;
  amount_inr: number;
  allocated_inr: number;
  refunded_inr: number;
  unallocated_inr: number;
  payment_date: string;
  method: string;
  reference_no: string | null;
  status: string;
  notes: string | null;
  journal_entry_id: string | null;
  allocations: PaymentAllocationView[];
}

export interface RefundRecord {
  id: string;
  refund_number: string;
  payment_id: string;
  receipt_number: string;
  student_code: string;
  student_name: string;
  branch_code: string;
  bank_account_name: string;
  refund_date: string;
  amount_inr: number;
  method: string;
  reference_no: string | null;
  reason: string;
}

export interface OpenInvoiceForPayment {
  id: string;
  invoice_number: string;
  student_id: string;
  branch_id: string | null;
  issue_date: string;
  due_date: string;
  total_inr: number;
  balance_inr: number;
  status: string;
}

export interface BankAccountOption {
  id: string;
  branch_id: string;
  branch_code: string;
  name: string;
  account_kind: string;
  current_balance_inr: number;
}

export interface ArAgingRow {
  invoice_id: string;
  invoice_number: string;
  branch_id: string | null;
  branch_code: string | null;
  student_id: string;
  student_code: string;
  student_name: string;
  student_phone: string | null;
  enrollment_id: string | null;
  issue_date: string;
  due_date: string;
  total_inr: number;
  paid_inr: number;
  credited_inr: number;
  balance_inr: number;
  status: string;
  days_past_due: number;
  aging_bucket: "current" | "1_30" | "31_60" | "61_90" | "over_90";
}

export async function listPayments(filters?: {
  branchId?: string;
  method?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: PaymentRecord[]; totalCount: number }> {
  const supabase = await createClient();
  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, filters?.pageSize ?? 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("payments")
    .select(
      `
      id, receipt_number, branch_id, student_id, bank_account_id, amount_inr, allocated_inr,
      refunded_inr, unallocated_inr, payment_date, method, reference_no, status, notes, journal_entry_id,
      branches(code),
      students(student_code, full_name),
      bank_cash_accounts(name),
      payment_allocations(id, invoice_id, allocated_inr, invoices(invoice_number))
    `,
      { count: "exact" }
    )
    .order("payment_date", { ascending: false })
    .range(from, to);

  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.method) query = query.eq("method", filters.method);
  if (filters?.status) query = query.eq("status", filters.status);

  const safeSearch = filters?.search ? sanitizePostgrestSearch(filters.search) : "";
  if (safeSearch) {
    query = query.or(
      `receipt_number.ilike.%${safeSearch}%,reference_no.ilike.%${safeSearch}%,notes.ilike.%${safeSearch}%`
    );
  }

  const { data, count, error } = await query;
  if (error) throw new Error(`Failed to load payments: ${error.message}`);

  const rows: PaymentRecord[] = (data ?? []).map((p) => {
    const br = Array.isArray(p.branches) ? p.branches[0] : p.branches;
    const st = Array.isArray(p.students) ? p.students[0] : p.students;
    const bank = Array.isArray(p.bank_cash_accounts)
      ? p.bank_cash_accounts[0]
      : p.bank_cash_accounts;
    const allocs = Array.isArray(p.payment_allocations) ? p.payment_allocations : [];

    return {
      id: p.id,
      receipt_number: p.receipt_number,
      branch_id: p.branch_id,
      branch_code: br?.code ?? "MAIN",
      student_id: p.student_id,
      student_code: st?.student_code ?? "",
      student_name: st?.full_name ?? "Student",
      bank_account_id: p.bank_account_id,
      bank_account_name: bank?.name ?? "—",
      amount_inr: Number(p.amount_inr ?? 0),
      allocated_inr: Number(p.allocated_inr ?? 0),
      refunded_inr: Number(p.refunded_inr ?? 0),
      unallocated_inr: Number(p.unallocated_inr ?? 0),
      payment_date: p.payment_date,
      method: p.method,
      reference_no: p.reference_no,
      status: p.status,
      notes: p.notes,
      journal_entry_id: p.journal_entry_id,
      allocations: allocs.map((a) => {
        const inv = Array.isArray(a.invoices) ? a.invoices[0] : a.invoices;
        return {
          id: a.id,
          invoice_id: a.invoice_id,
          invoice_number: inv?.invoice_number ?? "",
          allocated_inr: Number(a.allocated_inr ?? 0),
        };
      }),
    };
  });

  return { rows, totalCount: count ?? 0 };
}

export async function listRefunds(branchId?: string): Promise<RefundRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("student_refunds")
    .select(
      `
      id, refund_number, payment_id, refund_date, amount_inr, method, reference_no, reason,
      payments(receipt_number),
      students(student_code, full_name),
      branches(code),
      bank_cash_accounts(name)
    `
    )
    .order("refund_date", { ascending: false })
    .limit(100);

  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query;
  if (error) throw new Error(`Failed to load student refunds: ${error.message}`);

  return (data ?? []).map((r) => {
    const pay = Array.isArray(r.payments) ? r.payments[0] : r.payments;
    const st = Array.isArray(r.students) ? r.students[0] : r.students;
    const br = Array.isArray(r.branches) ? r.branches[0] : r.branches;
    const bank = Array.isArray(r.bank_cash_accounts)
      ? r.bank_cash_accounts[0]
      : r.bank_cash_accounts;
    return {
      id: r.id,
      refund_number: r.refund_number,
      payment_id: r.payment_id,
      receipt_number: pay?.receipt_number ?? "",
      student_code: st?.student_code ?? "",
      student_name: st?.full_name ?? "Student",
      branch_code: br?.code ?? "MAIN",
      bank_account_name: bank?.name ?? "Bank",
      refund_date: r.refund_date,
      amount_inr: Number(r.amount_inr ?? 0),
      method: r.method,
      reference_no: r.reference_no,
      reason: r.reason,
    };
  });
}

export async function listOpenInvoicesForPayment(): Promise<OpenInvoiceForPayment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("id, invoice_number, student_id, branch_id, issue_date, due_date, total_inr, balance_inr, status")
    .not("status", "in", "(draft,void,paid)")
    .gt("balance_inr", 0)
    .order("due_date", { ascending: true })
    .limit(300);

  if (error) throw new Error(`Failed to load open invoices: ${error.message}`);

  return (data ?? []).map((inv) => ({
    ...inv,
    total_inr: Number(inv.total_inr ?? 0),
    balance_inr: Number(inv.balance_inr ?? 0),
  }));
}

export async function listActiveBankCashAccounts(branchId?: string): Promise<BankAccountOption[]> {
  const supabase = await createClient();
  let query = supabase
    .from("bank_cash_accounts")
    .select("id, branch_id, name, account_kind, current_balance_inr, branches(code)")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query;
  if (error) throw new Error(`Failed to load bank/cash accounts: ${error.message}`);

  return (data ?? []).map((b) => {
    const br = Array.isArray(b.branches) ? b.branches[0] : b.branches;
    return {
      id: b.id,
      branch_id: b.branch_id,
      branch_code: br?.code ?? "MAIN",
      name: b.name,
      account_kind: b.account_kind,
      current_balance_inr: Number(b.current_balance_inr ?? 0),
    };
  });
}

export async function listAccountsReceivableAging(filters?: {
  branchId?: string;
  bucket?: string;
  search?: string;
}): Promise<{
  rows: ArAgingRow[];
  buckets: {
    current: number;
    d1_30: number;
    d31_60: number;
    d61_90: number;
    over_90: number;
    total: number;
  };
}> {
  const supabase = await createClient();
  let query = supabase
    .from("ar_aging_v")
    .select("*")
    .order("days_past_due", { ascending: false })
    .order("due_date", { ascending: true });

  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.bucket) query = query.eq("aging_bucket", filters.bucket);

  const safeSearch = filters?.search ? sanitizePostgrestSearch(filters.search) : "";
  if (safeSearch) {
    query = query.or(
      `invoice_number.ilike.%${safeSearch}%,student_name.ilike.%${safeSearch}%,student_code.ilike.%${safeSearch}%`
    );
  }

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load AR aging: ${error.message}`);

  const rows: ArAgingRow[] = (data ?? []).map((r) => ({
    ...r,
    total_inr: Number(r.total_inr ?? 0),
    paid_inr: Number(r.paid_inr ?? 0),
    credited_inr: Number(r.credited_inr ?? 0),
    balance_inr: Number(r.balance_inr ?? 0),
    days_past_due: Number(r.days_past_due ?? 0),
    aging_bucket: r.aging_bucket as ArAgingRow["aging_bucket"],
  }));

  const buckets = {
    current: 0,
    d1_30: 0,
    d31_60: 0,
    d61_90: 0,
    over_90: 0,
    total: 0,
  };
  for (const r of rows) {
    buckets.total += r.balance_inr;
    if (r.aging_bucket === "current") buckets.current += r.balance_inr;
    else if (r.aging_bucket === "1_30") buckets.d1_30 += r.balance_inr;
    else if (r.aging_bucket === "31_60") buckets.d31_60 += r.balance_inr;
    else if (r.aging_bucket === "61_90") buckets.d61_90 += r.balance_inr;
    else buckets.over_90 += r.balance_inr;
  }

  return { rows, buckets };
}
