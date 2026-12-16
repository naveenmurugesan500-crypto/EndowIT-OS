import { createClient } from "@/lib/supabase/server";

export interface BankCashAccountRecord {
  id: string;
  branch_id: string;
  branch_code: string;
  branch_name: string;
  gl_account_id: string;
  gl_account_label: string;
  name: string;
  account_kind: "cash" | "bank" | "payment_gateway";
  bank_name: string | null;
  account_number_masked: string | null;
  ifsc_code: string | null;
  opening_balance_inr: number;
  current_balance_inr: number;
  is_active: boolean;
}

export interface BankTransactionRecord {
  id: string;
  branch_id: string;
  branch_code: string;
  bank_account_id: string;
  bank_account_name: string;
  tx_date: string;
  tx_type: string;
  direction: "inflow" | "outflow";
  amount_inr: number;
  description: string;
  reference_no: string | null;
  journal_entry_id: string | null;
  is_reconciled: boolean;
  statement_date: string | null;
}

export async function listBankAccountsDetailed(
  branchId?: string
): Promise<BankCashAccountRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("bank_cash_accounts")
    .select(
      `
      id, branch_id, gl_account_id, name, account_kind, bank_name,
      account_number_masked, ifsc_code, opening_balance_inr, current_balance_inr, is_active,
      branches(code, name),
      chart_of_accounts(code, name)
    `
    )
    .order("name", { ascending: true });

  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query;
  if (error) throw new Error(`Failed to load bank & cash accounts: ${error.message}`);

  return (data ?? []).map((b) => {
    const br = Array.isArray(b.branches) ? b.branches[0] : b.branches;
    const coa = Array.isArray(b.chart_of_accounts)
      ? b.chart_of_accounts[0]
      : b.chart_of_accounts;
    return {
      id: b.id,
      branch_id: b.branch_id,
      branch_code: br?.code ?? "MAIN",
      branch_name: br?.name ?? "Main Campus",
      gl_account_id: b.gl_account_id,
      gl_account_label: coa ? `${coa.code} — ${coa.name}` : "Bank GL",
      name: b.name,
      account_kind: b.account_kind as BankCashAccountRecord["account_kind"],
      bank_name: b.bank_name,
      account_number_masked: b.account_number_masked,
      ifsc_code: b.ifsc_code,
      opening_balance_inr: Number(b.opening_balance_inr ?? 0),
      current_balance_inr: Number(b.current_balance_inr ?? 0),
      is_active: b.is_active,
    };
  });
}

export async function listBankTransactions(filters?: {
  branchId?: string;
  bankAccountId?: string;
  reconciled?: "all" | "reconciled" | "unreconciled";
}): Promise<BankTransactionRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("bank_transactions")
    .select(
      `
      id, branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr,
      description, reference_no, journal_entry_id, is_reconciled, statement_date,
      branches(code),
      bank_cash_accounts(name)
    `
    )
    .order("tx_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(250);

  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.bankAccountId) query = query.eq("bank_account_id", filters.bankAccountId);
  if (filters?.reconciled === "reconciled") query = query.eq("is_reconciled", true);
  if (filters?.reconciled === "unreconciled") query = query.eq("is_reconciled", false);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to load bank transactions: ${error.message}`);

  return (data ?? []).map((tx) => {
    const br = Array.isArray(tx.branches) ? tx.branches[0] : tx.branches;
    const bank = Array.isArray(tx.bank_cash_accounts)
      ? tx.bank_cash_accounts[0]
      : tx.bank_cash_accounts;
    return {
      id: tx.id,
      branch_id: tx.branch_id,
      branch_code: br?.code ?? "MAIN",
      bank_account_id: tx.bank_account_id,
      bank_account_name: bank?.name ?? "Account",
      tx_date: tx.tx_date,
      tx_type: tx.tx_type,
      direction: tx.direction as BankTransactionRecord["direction"],
      amount_inr: Number(tx.amount_inr ?? 0),
      description: tx.description,
      reference_no: tx.reference_no,
      journal_entry_id: tx.journal_entry_id,
      is_reconciled: tx.is_reconciled,
      statement_date: tx.statement_date,
    };
  });
}
