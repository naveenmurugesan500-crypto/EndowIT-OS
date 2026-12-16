import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";

export interface JournalLineView {
  id: string;
  line_no: number;
  account_id: string;
  account_code: string;
  account_name: string;
  debit_inr: number;
  credit_inr: number;
  description: string | null;
}

export interface JournalEntryRecord {
  id: string;
  entry_number: string;
  branch_id: string;
  branch_code: string;
  branch_name: string;
  entry_date: string;
  description: string;
  source_type: string;
  source_id: string | null;
  reference_no: string | null;
  status: "draft" | "posted" | "reversed";
  reversed_entry_id: string | null;
  reversed_by_entry_id: string | null;
  posted_at: string | null;
  created_at: string;
  total_debit_inr: number;
  total_credit_inr: number;
  lines: JournalLineView[];
}

export interface GeneralLedgerRow {
  line_id: string;
  journal_entry_id: string;
  entry_number: string;
  entry_date: string;
  branch_id: string;
  branch_code: string;
  branch_name: string;
  source_type: string;
  reference_no: string | null;
  entry_description: string;
  line_description: string | null;
  line_no: number;
  account_id: string;
  account_code: string;
  account_name: string;
  account_type: string;
  normal_balance: string;
  debit_inr: number;
  credit_inr: number;
  student_code: string | null;
  student_name: string | null;
  vendor_name: string | null;
  entry_status: string;
}

export async function listJournalEntries(filters?: {
  branchId?: string;
  sourceType?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: JournalEntryRecord[]; totalCount: number }> {
  const supabase = await createClient();
  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, filters?.pageSize ?? 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("journal_entries")
    .select(
      `
      id, entry_number, branch_id, entry_date, description, source_type, source_id,
      reference_no, status, reversed_entry_id, reversed_by_entry_id, posted_at, created_at,
      branches(code, name),
      journal_lines(
        id, line_no, account_id, debit_inr, credit_inr, description,
        chart_of_accounts(code, name)
      )
    `,
      { count: "exact" }
    )
    .order("entry_date", { ascending: false })
    .order("entry_number", { ascending: false })
    .range(from, to);

  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.sourceType) query = query.eq("source_type", filters.sourceType);
  if (filters?.status) query = query.eq("status", filters.status);
  if (filters?.dateFrom) query = query.gte("entry_date", filters.dateFrom);
  if (filters?.dateTo) query = query.lte("entry_date", filters.dateTo);

  const safeSearch = filters?.search ? sanitizePostgrestSearch(filters.search) : "";
  if (safeSearch) {
    query = query.or(
      `entry_number.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%,reference_no.ilike.%${safeSearch}%`
    );
  }

  const { data, count, error } = await query;
  if (error) {
    throw new Error(`Failed to load journal entries: ${error.message}`);
  }

  const rows: JournalEntryRecord[] = (data ?? []).map((item) => {
    const branch = Array.isArray(item.branches) ? item.branches[0] : item.branches;
    const rawLines = Array.isArray(item.journal_lines) ? item.journal_lines : [];
    const lines: JournalLineView[] = rawLines
      .map((line) => {
        const coa = Array.isArray(line.chart_of_accounts)
          ? line.chart_of_accounts[0]
          : line.chart_of_accounts;
        return {
          id: line.id,
          line_no: Number(line.line_no),
          account_id: line.account_id,
          account_code: coa?.code ?? "----",
          account_name: coa?.name ?? "Unknown Account",
          debit_inr: Number(line.debit_inr ?? 0),
          credit_inr: Number(line.credit_inr ?? 0),
          description: line.description ?? null,
        };
      })
      .sort((a, b) => a.line_no - b.line_no);

    return {
      id: item.id,
      entry_number: item.entry_number,
      branch_id: item.branch_id,
      branch_code: branch?.code ?? "MAIN",
      branch_name: branch?.name ?? "Main Campus",
      entry_date: item.entry_date,
      description: item.description,
      source_type: item.source_type,
      source_id: item.source_id,
      reference_no: item.reference_no,
      status: item.status as JournalEntryRecord["status"],
      reversed_entry_id: item.reversed_entry_id,
      reversed_by_entry_id: item.reversed_by_entry_id,
      posted_at: item.posted_at,
      created_at: item.created_at,
      total_debit_inr: lines.reduce((sum, l) => sum + l.debit_inr, 0),
      total_credit_inr: lines.reduce((sum, l) => sum + l.credit_inr, 0),
      lines,
    };
  });

  return { rows, totalCount: count ?? 0 };
}

export async function listGeneralLedger(filters?: {
  branchId?: string;
  accountId?: string;
  sourceType?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  rows: GeneralLedgerRow[];
  totalCount: number;
  totalDebitInr: number;
  totalCreditInr: number;
}> {
  const supabase = await createClient();
  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, filters?.pageSize ?? 25));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("general_ledger_v")
    .select("*", { count: "exact" })
    .order("entry_date", { ascending: false })
    .order("entry_number", { ascending: false })
    .order("line_no", { ascending: true })
    .range(from, to);

  let totalsQuery = supabase
    .from("general_ledger_v")
    .select("debit_inr, credit_inr");

  if (filters?.branchId) {
    query = query.eq("branch_id", filters.branchId);
    totalsQuery = totalsQuery.eq("branch_id", filters.branchId);
  }
  if (filters?.accountId) {
    query = query.eq("account_id", filters.accountId);
    totalsQuery = totalsQuery.eq("account_id", filters.accountId);
  }
  if (filters?.sourceType) {
    query = query.eq("source_type", filters.sourceType);
    totalsQuery = totalsQuery.eq("source_type", filters.sourceType);
  }
  if (filters?.dateFrom) {
    query = query.gte("entry_date", filters.dateFrom);
    totalsQuery = totalsQuery.gte("entry_date", filters.dateFrom);
  }
  if (filters?.dateTo) {
    query = query.lte("entry_date", filters.dateTo);
    totalsQuery = totalsQuery.lte("entry_date", filters.dateTo);
  }

  const safeSearch = filters?.search ? sanitizePostgrestSearch(filters.search) : "";
  if (safeSearch) {
    const cond = `entry_number.ilike.%${safeSearch}%,entry_description.ilike.%${safeSearch}%,account_name.ilike.%${safeSearch}%,account_code.ilike.%${safeSearch}%`;
    query = query.or(cond);
    totalsQuery = totalsQuery.or(cond);
  }

  const [{ data, count, error }, { data: sumRows, error: sumErr }] = await Promise.all([
    query,
    totalsQuery,
  ]);

  if (error) throw new Error(`Failed to load General Ledger: ${error.message}`);
  if (sumErr) throw new Error(`Failed to compute GL totals: ${sumErr.message}`);

  const totalDebitInr = (sumRows ?? []).reduce((s, r) => s + Number(r.debit_inr ?? 0), 0);
  const totalCreditInr = (sumRows ?? []).reduce((s, r) => s + Number(r.credit_inr ?? 0), 0);

  return {
    rows: (data ?? []).map((r) => ({
      ...r,
      debit_inr: Number(r.debit_inr ?? 0),
      credit_inr: Number(r.credit_inr ?? 0),
    })),
    totalCount: count ?? 0,
    totalDebitInr,
    totalCreditInr,
  };
}
