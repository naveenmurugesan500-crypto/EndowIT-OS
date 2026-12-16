import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";

export interface ChartAccountRecord {
  id: string;
  code: string;
  name: string;
  account_type: "asset" | "liability" | "equity" | "income" | "expense";
  sub_type: string | null;
  normal_balance: "debit" | "credit";
  parent_id: string | null;
  description: string | null;
  is_group: boolean;
  is_system: boolean;
  is_active: boolean;
  total_debit_inr: number;
  total_credit_inr: number;
  net_balance_inr: number;
}

export interface FinancialPeriodRecord {
  id: string;
  code: string;
  name: string;
  start_date: string;
  end_date: string;
  status: "open" | "closed" | "locked";
  closed_at: string | null;
  notes: string | null;
}

export async function listChartOfAccounts(filters?: {
  search?: string;
  accountType?: string;
  activeOnly?: boolean;
}): Promise<ChartAccountRecord[]> {
  const supabase = await createClient();

  let query = supabase
    .from("chart_of_accounts")
    .select(
      "id, code, name, account_type, sub_type, normal_balance, parent_id, description, is_group, is_system, is_active"
    )
    .order("code", { ascending: true });

  if (filters?.accountType) {
    query = query.eq("account_type", filters.accountType);
  }
  if (filters?.activeOnly) {
    query = query.eq("is_active", true);
  }
  const safeSearch = filters?.search ? sanitizePostgrestSearch(filters.search) : "";
  if (safeSearch) {
    query = query.or(`code.ilike.%${safeSearch}%,name.ilike.%${safeSearch}%`);
  }

  const [{ data: accounts, error: accErr }, { data: tbRows }] = await Promise.all([
    query,
    supabase
      .from("trial_balance_v")
      .select("account_id, total_debit_inr, total_credit_inr, net_balance_inr"),
  ]);

  if (accErr) {
    throw new Error(`Failed to load Chart of Accounts: ${accErr.message}`);
  }

  const tbMap = new Map<string, { debit: number; credit: number; net: number }>();
  for (const row of tbRows ?? []) {
    tbMap.set(row.account_id, {
      debit: Number(row.total_debit_inr ?? 0),
      credit: Number(row.total_credit_inr ?? 0),
      net: Number(row.net_balance_inr ?? 0),
    });
  }

  return (accounts ?? []).map((acc) => {
    const tb = tbMap.get(acc.id);
    return {
      ...acc,
      account_type: acc.account_type as ChartAccountRecord["account_type"],
      normal_balance: acc.normal_balance as ChartAccountRecord["normal_balance"],
      total_debit_inr: tb?.debit ?? 0,
      total_credit_inr: tb?.credit ?? 0,
      net_balance_inr: tb?.net ?? 0,
    };
  });
}

export async function listPostableAccountOptions(filters?: {
  accountTypes?: Array<"asset" | "liability" | "equity" | "income" | "expense">;
}): Promise<Array<{ id: string; code: string; name: string; account_type: string; normal_balance: string }>> {
  const supabase = await createClient();
  let query = supabase
    .from("chart_of_accounts")
    .select("id, code, name, account_type, normal_balance")
    .eq("is_active", true)
    .eq("is_group", false)
    .order("code", { ascending: true });

  if (filters?.accountTypes && filters.accountTypes.length > 0) {
    query = query.in("account_type", filters.accountTypes);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load GL account options: ${error.message}`);
  }
  return data ?? [];
}

export async function listFinancialPeriods(): Promise<FinancialPeriodRecord[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("financial_periods")
    .select("id, code, name, start_date, end_date, status, closed_at, notes")
    .order("start_date", { ascending: false });

  if (error) {
    throw new Error(`Failed to load financial periods: ${error.message}`);
  }
  return (data ?? []).map((p) => ({
    ...p,
    status: p.status as FinancialPeriodRecord["status"],
  }));
}
