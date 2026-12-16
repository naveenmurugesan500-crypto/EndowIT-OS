import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";

export interface VendorRecord {
  id: string;
  branch_id: string;
  branch_code: string;
  vendor_code: string;
  name: string;
  category: string;
  gstin: string | null;
  state_code: string;
  state_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  is_active: boolean;
}

export interface VendorBillRecord {
  id: string;
  bill_number: string;
  vendor_invoice_ref: string | null;
  branch_id: string;
  branch_code: string;
  vendor_id: string;
  vendor_code: string;
  vendor_name: string;
  expense_account_id: string;
  expense_account_label: string;
  bill_date: string;
  due_date: string;
  gst_type: string;
  tax_rate_pct: number;
  subtotal_inr: number;
  cgst_inr: number;
  sgst_inr: number;
  igst_inr: number;
  tax_inr: number;
  total_inr: number;
  paid_inr: number;
  balance_inr: number;
  status: string;
  notes: string | null;
}

export interface VendorPaymentRecord {
  id: string;
  payment_number: string;
  branch_code: string;
  vendor_name: string;
  bill_number: string;
  bank_account_name: string;
  payment_date: string;
  amount_inr: number;
  method: string;
  reference_no: string | null;
}

export interface ExpenseRecord {
  id: string;
  expense_number: string | null;
  branch_id: string | null;
  branch_code: string;
  expense_date: string;
  category: string;
  vendor_id: string | null;
  vendor_name: string;
  description: string;
  gst_type: string;
  tax_rate_pct: number;
  cgst_inr: number;
  sgst_inr: number;
  igst_inr: number;
  tax_inr: number;
  amount_inr: number;
  payment_method: string;
  reference_no: string | null;
  status: string;
  expense_account_id: string | null;
  expense_account_label: string | null;
  bank_account_id: string | null;
  bank_account_name: string | null;
}

export async function listVendors(
  branchId?: string,
  activeOnly = false
): Promise<VendorRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("vendors")
    .select(
      "id, branch_id, vendor_code, name, category, gstin, state_code, state_name, email, phone, address, is_active, branches(code)"
    )
    .order("name", { ascending: true });

  if (branchId) query = query.eq("branch_id", branchId);
  if (activeOnly) query = query.eq("is_active", true);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load vendors: ${error.message}`);

  return (data ?? []).map((v) => {
    const br = Array.isArray(v.branches) ? v.branches[0] : v.branches;
    return {
      ...v,
      branch_code: br?.code ?? "MAIN",
    };
  });
}

export async function listVendorBills(filters?: {
  branchId?: string;
  status?: string;
  search?: string;
}): Promise<VendorBillRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("vendor_bills")
    .select(
      `
      id, bill_number, vendor_invoice_ref, branch_id, vendor_id, expense_account_id,
      bill_date, due_date, gst_type, tax_rate_pct, subtotal_inr, cgst_inr, sgst_inr,
      igst_inr, tax_inr, total_inr, paid_inr, balance_inr, status, notes,
      branches(code),
      vendors(vendor_code, name),
      chart_of_accounts(code, name)
    `
    )
    .order("bill_date", { ascending: false })
    .order("bill_number", { ascending: false })
    .limit(200);

  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.status) query = query.eq("status", filters.status);

  const safeSearch = filters?.search ? sanitizePostgrestSearch(filters.search) : "";
  if (safeSearch) {
    query = query.or(
      `bill_number.ilike.%${safeSearch}%,vendor_invoice_ref.ilike.%${safeSearch}%,notes.ilike.%${safeSearch}%`
    );
  }

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load vendor bills: ${error.message}`);

  return (data ?? []).map((b) => {
    const br = Array.isArray(b.branches) ? b.branches[0] : b.branches;
    const vd = Array.isArray(b.vendors) ? b.vendors[0] : b.vendors;
    const coa = Array.isArray(b.chart_of_accounts)
      ? b.chart_of_accounts[0]
      : b.chart_of_accounts;
    return {
      id: b.id,
      bill_number: b.bill_number,
      vendor_invoice_ref: b.vendor_invoice_ref,
      branch_id: b.branch_id,
      branch_code: br?.code ?? "MAIN",
      vendor_id: b.vendor_id,
      vendor_code: vd?.vendor_code ?? "",
      vendor_name: vd?.name ?? "Vendor",
      expense_account_id: b.expense_account_id,
      expense_account_label: coa ? `${coa.code} — ${coa.name}` : "Expense",
      bill_date: b.bill_date,
      due_date: b.due_date,
      gst_type: b.gst_type,
      tax_rate_pct: Number(b.tax_rate_pct ?? 0),
      subtotal_inr: Number(b.subtotal_inr ?? 0),
      cgst_inr: Number(b.cgst_inr ?? 0),
      sgst_inr: Number(b.sgst_inr ?? 0),
      igst_inr: Number(b.igst_inr ?? 0),
      tax_inr: Number(b.tax_inr ?? 0),
      total_inr: Number(b.total_inr ?? 0),
      paid_inr: Number(b.paid_inr ?? 0),
      balance_inr: Number(b.balance_inr ?? 0),
      status: b.status,
      notes: b.notes,
    };
  });
}

export async function listVendorPayments(branchId?: string): Promise<VendorPaymentRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("vendor_payments")
    .select(
      `
      id, payment_number, payment_date, amount_inr, method, reference_no,
      branches(code),
      vendors(name),
      vendor_bills(bill_number),
      bank_cash_accounts(name)
    `
    )
    .order("payment_date", { ascending: false })
    .limit(100);

  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query;
  if (error) throw new Error(`Failed to load vendor payments: ${error.message}`);

  return (data ?? []).map((vp) => {
    const br = Array.isArray(vp.branches) ? vp.branches[0] : vp.branches;
    const vd = Array.isArray(vp.vendors) ? vp.vendors[0] : vp.vendors;
    const bill = Array.isArray(vp.vendor_bills) ? vp.vendor_bills[0] : vp.vendor_bills;
    const bank = Array.isArray(vp.bank_cash_accounts)
      ? vp.bank_cash_accounts[0]
      : vp.bank_cash_accounts;
    return {
      id: vp.id,
      payment_number: vp.payment_number,
      branch_code: br?.code ?? "MAIN",
      vendor_name: vd?.name ?? "Vendor",
      bill_number: bill?.bill_number ?? "",
      bank_account_name: bank?.name ?? "Bank",
      payment_date: vp.payment_date,
      amount_inr: Number(vp.amount_inr ?? 0),
      method: vp.method,
      reference_no: vp.reference_no,
    };
  });
}

export async function listExpenses(filters?: {
  branchId?: string;
  status?: string;
  category?: string;
  search?: string;
}): Promise<ExpenseRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("expenses")
    .select(
      `
      id, expense_number, branch_id, expense_date, category, vendor_id, vendor_name,
      description, gst_type, tax_rate_pct, cgst_inr, sgst_inr, igst_inr, tax_inr,
      amount_inr, payment_method, receipt_url, status, expense_account_id, bank_account_id,
      branches(code),
      chart_of_accounts(code, name),
      bank_cash_accounts(name)
    `
    )
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);

  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.status) query = query.eq("status", filters.status);
  if (filters?.category) query = query.eq("category", filters.category);

  const safeSearch = filters?.search ? sanitizePostgrestSearch(filters.search) : "";
  if (safeSearch) {
    query = query.or(
      `expense_number.ilike.%${safeSearch}%,vendor_name.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%`
    );
  }

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load expenses: ${error.message}`);

  return (data ?? []).map((exp) => {
    const br = Array.isArray(exp.branches) ? exp.branches[0] : exp.branches;
    const coa = Array.isArray(exp.chart_of_accounts)
      ? exp.chart_of_accounts[0]
      : exp.chart_of_accounts;
    const bank = Array.isArray(exp.bank_cash_accounts)
      ? exp.bank_cash_accounts[0]
      : exp.bank_cash_accounts;
    return {
      id: exp.id,
      expense_number: exp.expense_number,
      branch_id: exp.branch_id,
      branch_code: br?.code ?? "MAIN",
      expense_date: exp.expense_date,
      category: exp.category,
      vendor_id: exp.vendor_id,
      vendor_name: exp.vendor_name,
      description: exp.description,
      gst_type: exp.gst_type,
      tax_rate_pct: Number(exp.tax_rate_pct ?? 0),
      cgst_inr: Number(exp.cgst_inr ?? 0),
      sgst_inr: Number(exp.sgst_inr ?? 0),
      igst_inr: Number(exp.igst_inr ?? 0),
      tax_inr: Number(exp.tax_inr ?? 0),
      amount_inr: Number(exp.amount_inr ?? 0),
      payment_method: exp.payment_method,
      reference_no: exp.receipt_url,
      status: exp.status,
      expense_account_id: exp.expense_account_id,
      expense_account_label: coa ? `${coa.code} — ${coa.name}` : null,
      bank_account_id: exp.bank_account_id,
      bank_account_name: bank?.name ?? null,
    };
  });
}
