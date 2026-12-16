import { createClient } from "@/lib/supabase/server";
import { roundINR } from "@/modules/finance/utils";

export interface GstBranchSummaryRow {
  branch_id: string;
  branch_code: string;
  branch_name: string;
  branch_gstin: string | null;
  state_code: string;
  state_name: string;
  default_sac_code: string;
  net_taxable_sales_inr: number;
  output_cgst_inr: number;
  output_sgst_inr: number;
  output_igst_inr: number;
  input_cgst_inr: number;
  input_sgst_inr: number;
  input_igst_inr: number;
}

export interface TrialBalanceLine {
  account_id: string;
  account_code: string;
  account_name: string;
  account_type: "asset" | "liability" | "equity" | "income" | "expense";
  normal_balance: "debit" | "credit";
  total_debit_inr: number;
  total_credit_inr: number;
  net_balance_inr: number;
}

export interface FinancialStatementsReport {
  trialBalance: TrialBalanceLine[];
  totalTrialDebit: number;
  totalTrialCredit: number;
  isBalanced: boolean;
  incomeLines: TrialBalanceLine[];
  expenseLines: TrialBalanceLine[];
  totalIncomeInr: number;
  totalExpenseInr: number;
  netSurplusInr: number;
  assetLines: TrialBalanceLine[];
  liabilityLines: TrialBalanceLine[];
  equityLines: TrialBalanceLine[];
  totalAssetsInr: number;
  totalLiabilitiesInr: number;
  totalEquityWithSurplusInr: number;
  cashInflowsInr: number;
  cashOutflowsInr: number;
  netCashFlowInr: number;
  cashByType: Array<{ tx_type: string; direction: string; amount_inr: number }>;
}

export async function listGstBranchSummaries(
  branchId?: string
): Promise<GstBranchSummaryRow[]> {
  const supabase = await createClient();
  let sumQuery = supabase.from("gst_summary_v").select("*").order("branch_code", { ascending: true });
  let brQuery = supabase
    .from("branches")
    .select("id, default_sac_code")
    .eq("is_active", true);

  if (branchId) {
    sumQuery = sumQuery.eq("branch_id", branchId);
    brQuery = brQuery.eq("id", branchId);
  }

  const [{ data: rows, error }, { data: branches }] = await Promise.all([sumQuery, brQuery]);
  if (error) throw new Error(`Failed to load GST summary: ${error.message}`);

  const sacMap = new Map((branches ?? []).map((b) => [b.id, b.default_sac_code ?? "999293"]));

  return (rows ?? []).map((r) => ({
    branch_id: r.branch_id,
    branch_code: r.branch_code,
    branch_name: r.branch_name,
    branch_gstin: r.branch_gstin,
    state_code: r.state_code,
    state_name: r.state_name,
    default_sac_code: sacMap.get(r.branch_id) ?? "999293",
    net_taxable_sales_inr: Number(r.net_taxable_sales_inr ?? 0),
    output_cgst_inr: Number(r.output_cgst_inr ?? 0),
    output_sgst_inr: Number(r.output_sgst_inr ?? 0),
    output_igst_inr: Number(r.output_igst_inr ?? 0),
    input_cgst_inr: Number(r.input_cgst_inr ?? 0),
    input_sgst_inr: Number(r.input_sgst_inr ?? 0),
    input_igst_inr: Number(r.input_igst_inr ?? 0),
  }));
}

export async function getFinancialStatements(filters?: {
  branchId?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<FinancialStatementsReport> {
  const supabase = await createClient();

  const [{ data: coaRows, error: coaErr }, glQueryRes, cashQueryRes] = await Promise.all([
    supabase
      .from("chart_of_accounts")
      .select("id, code, name, account_type, normal_balance, is_group")
      .eq("is_group", false)
      .order("code", { ascending: true }),
    (() => {
      let q = supabase
        .from("general_ledger_v")
        .select("account_id, debit_inr, credit_inr");
      if (filters?.branchId) q = q.eq("branch_id", filters.branchId);
      if (filters?.dateFrom) q = q.gte("entry_date", filters.dateFrom);
      if (filters?.dateTo) q = q.lte("entry_date", filters.dateTo);
      return q;
    })(),
    (() => {
      let cq = supabase
        .from("bank_transactions")
        .select("tx_type, direction, amount_inr");
      if (filters?.branchId) cq = cq.eq("branch_id", filters.branchId);
      if (filters?.dateFrom) cq = cq.gte("tx_date", filters.dateFrom);
      if (filters?.dateTo) cq = cq.lte("tx_date", filters.dateTo);
      return cq;
    })(),
  ]);

  if (coaErr) throw new Error(`Failed to load accounts for reports: ${coaErr.message}`);
  if (glQueryRes.error) throw new Error(`Failed to aggregate GL balances: ${glQueryRes.error.message}`);
  if (cashQueryRes.error) throw new Error(`Failed to load cash flow summary: ${cashQueryRes.error.message}`);

  const agg = new Map<string, { debit: number; credit: number }>();
  for (const row of glQueryRes.data ?? []) {
    const cur = agg.get(row.account_id) ?? { debit: 0, credit: 0 };
    cur.debit = roundINR(cur.debit + Number(row.debit_inr ?? 0));
    cur.credit = roundINR(cur.credit + Number(row.credit_inr ?? 0));
    agg.set(row.account_id, cur);
  }

  const trialBalance: TrialBalanceLine[] = (coaRows ?? []).map((acct) => {
    const sums = agg.get(acct.id) ?? { debit: 0, credit: 0 };
    const net =
      acct.normal_balance === "debit"
        ? roundINR(sums.debit - sums.credit)
        : roundINR(sums.credit - sums.debit);
    return {
      account_id: acct.id,
      account_code: acct.code,
      account_name: acct.name,
      account_type: acct.account_type as TrialBalanceLine["account_type"],
      normal_balance: acct.normal_balance as TrialBalanceLine["normal_balance"],
      total_debit_inr: sums.debit,
      total_credit_inr: sums.credit,
      net_balance_inr: net,
    };
  });

  const totalTrialDebit = roundINR(
    trialBalance.reduce((s, r) => s + r.total_debit_inr, 0)
  );
  const totalTrialCredit = roundINR(
    trialBalance.reduce((s, r) => s + r.total_credit_inr, 0)
  );
  const isBalanced = Math.abs(totalTrialDebit - totalTrialCredit) < 0.01;

  const incomeLines = trialBalance.filter((l) => l.account_type === "income");
  const expenseLines = trialBalance.filter((l) => l.account_type === "expense");
  const assetLines = trialBalance.filter((l) => l.account_type === "asset");
  const liabilityLines = trialBalance.filter((l) => l.account_type === "liability");
  const equityLines = trialBalance.filter((l) => l.account_type === "equity");

  // Contra-revenue (normal_balance = debit inside income class) reduces income
  const totalIncomeInr = roundINR(
    incomeLines.reduce(
      (s, l) => s + (l.normal_balance === "credit" ? l.net_balance_inr : -l.net_balance_inr),
      0
    )
  );
  const totalExpenseInr = roundINR(
    expenseLines.reduce(
      (s, l) => s + (l.normal_balance === "debit" ? l.net_balance_inr : -l.net_balance_inr),
      0
    )
  );
  const netSurplusInr = roundINR(totalIncomeInr - totalExpenseInr);

  const totalAssetsInr = roundINR(assetLines.reduce((s, l) => s + l.net_balance_inr, 0));
  const totalLiabilitiesInr = roundINR(
    liabilityLines.reduce((s, l) => s + l.net_balance_inr, 0)
  );
  const baseEquity = roundINR(equityLines.reduce((s, l) => s + l.net_balance_inr, 0));
  const totalEquityWithSurplusInr = roundINR(baseEquity + netSurplusInr);

  const cashGroupMap = new Map<string, { tx_type: string; direction: string; amount_inr: number }>();
  let cashInflowsInr = 0;
  let cashOutflowsInr = 0;

  for (const tx of cashQueryRes.data ?? []) {
    const amt = Number(tx.amount_inr ?? 0);
    if (tx.direction === "inflow") cashInflowsInr = roundINR(cashInflowsInr + amt);
    else cashOutflowsInr = roundINR(cashOutflowsInr + amt);
    const key = `${tx.tx_type}:${tx.direction}`;
    const prev = cashGroupMap.get(key) ?? {
      tx_type: tx.tx_type,
      direction: tx.direction,
      amount_inr: 0,
    };
    prev.amount_inr = roundINR(prev.amount_inr + amt);
    cashGroupMap.set(key, prev);
  }

  return {
    trialBalance,
    totalTrialDebit,
    totalTrialCredit,
    isBalanced,
    incomeLines,
    expenseLines,
    totalIncomeInr,
    totalExpenseInr,
    netSurplusInr,
    assetLines,
    liabilityLines,
    equityLines,
    totalAssetsInr,
    totalLiabilitiesInr,
    totalEquityWithSurplusInr,
    cashInflowsInr,
    cashOutflowsInr,
    netCashFlowInr: roundINR(cashInflowsInr - cashOutflowsInr),
    cashByType: Array.from(cashGroupMap.values()),
  };
}
