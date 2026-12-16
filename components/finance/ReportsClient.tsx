"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Download } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { triggerDownload } from "@/lib/utils/download";
import type { BranchOption } from "@/modules/academics/branches/queries";
import type { FinancialStatementsReport } from "@/modules/finance/reports/queries";

interface ReportsClientProps {
  statements: FinancialStatementsReport;
  branches: BranchOption[];
  canExport: boolean;
}

export function ReportsClient({ statements, branches, canExport }: ReportsClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [tab, setTab] = React.useState<"tb" | "pnl" | "bs" | "cf">("tb");
  const [branchId, setBranchId] = React.useState(searchParams.get("branchId") ?? "");
  const [dateFrom, setDateFrom] = React.useState(searchParams.get("dateFrom") ?? "");
  const [dateTo, setDateTo] = React.useState(searchParams.get("dateTo") ?? "");

  const pushQuery = (updates: Record<string, string | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (!v) params.delete(k);
      else params.set(k, v);
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  const activeTB = React.useMemo(
    () =>
      statements.trialBalance.filter(
        (l) => l.total_debit_inr > 0 || l.total_credit_inr > 0
      ),
    [statements.trialBalance]
  );

  const bsCheckDiff =
    Math.round(
      (statements.totalAssetsInr -
        (statements.totalLiabilitiesInr + statements.totalEquityWithSurplusInr)) *
        100
    ) / 100;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Statements & Audit Reports"
        description="Live Trial Balance, Income Statement (P&L), Balance Sheet, and Cash Flow compiled directly from posted General Ledger entries."
        actions={
          canExport ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  triggerDownload(
                    `/api/exports/trial_balance?format=csv${branchId ? `&branchId=${branchId}` : ""}`
                  )
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  triggerDownload(
                    `/api/exports/trial_balance?format=xlsx${branchId ? `&branchId=${branchId}` : ""}`
                  )
                }
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export XLSX
              </Button>
            </>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Trial Balance (Dr = Cr)
            </p>
            <div className="mt-1 flex items-center gap-2">
              <span className="font-mono text-xl font-bold text-slate-900">
                <CurrencyText value={statements.totalTrialDebit} />
              </span>
              <Badge variant={statements.isBalanced ? "success" : "danger"}>
                <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                {statements.isBalanced ? "Balanced" : "Variance"}
              </Badge>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Net Surplus / (Deficit)
            </p>
            <p
              className={`mt-1 font-mono text-xl font-bold ${
                statements.netSurplusInr >= 0 ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              <CurrencyText value={statements.netSurplusInr} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Assets
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-slate-900">
              <CurrencyText value={statements.totalAssetsInr} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Net Operating Cash Flow
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-blue-700">
              <CurrencyText value={statements.netCashFlowInr} />
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
        <div>
          <Label htmlFor="rep-branch">Branch Scope</Label>
          <Select
            id="rep-branch"
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              pushQuery({ branchId: e.target.value });
            }}
          >
            <option value="">All Accessible Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="rep-from">From Date</Label>
          <Input id="rep-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="rep-to">To Date</Label>
          <Input id="rep-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <div className="flex items-end">
          <Button
            type="button"
            className="w-full"
            onClick={() => pushQuery({ branchId, dateFrom, dateTo })}
          >
            Run Statements
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={tab === "tb" ? "default" : "outline"} onClick={() => setTab("tb")}>
          Trial Balance
        </Button>
        <Button type="button" size="sm" variant={tab === "pnl" ? "default" : "outline"} onClick={() => setTab("pnl")}>
          Profit & Loss (Income Statement)
        </Button>
        <Button type="button" size="sm" variant={tab === "bs" ? "default" : "outline"} onClick={() => setTab("bs")}>
          Balance Sheet
        </Button>
        <Button type="button" size="sm" variant={tab === "cf" ? "default" : "outline"} onClick={() => setTab("cf")}>
          Cash Flow Summary
        </Button>
      </div>

      {tab === "tb" ? (
        <Card>
          <CardHeader>
            <CardTitle>Trial Balance</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left">Code</th>
                  <th scope="col" className="px-3 py-2 text-left">GL Account</th>
                  <th scope="col" className="px-3 py-2 text-left">Class</th>
                  <th scope="col" className="px-3 py-2 text-right">Total Debit</th>
                  <th scope="col" className="px-3 py-2 text-right">Total Credit</th>
                  <th scope="col" className="px-3 py-2 text-right">Net Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeTB.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-sm text-slate-500">
                      No posted ledger balances in the selected period.
                    </td>
                  </tr>
                ) : (
                  activeTB.map((line) => (
                    <tr key={line.account_id}>
                      <td className="px-3 py-2 font-mono text-xs font-semibold text-slate-800">{line.account_code}</td>
                      <td className="px-3 py-2 font-medium text-slate-900">{line.account_name}</td>
                      <td className="px-3 py-2 text-xs uppercase text-slate-500">{line.account_type}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs"><CurrencyText value={line.total_debit_inr} /></td>
                      <td className="px-3 py-2 text-right font-mono text-xs"><CurrencyText value={line.total_credit_inr} /></td>
                      <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-slate-900">
                        <CurrencyText value={line.net_balance_inr} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
                <tr>
                  <td colSpan={3} className="px-3 py-2 text-right text-xs uppercase text-slate-600">
                    Grand Totals
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-sm">
                    <CurrencyText value={statements.totalTrialDebit} />
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-sm">
                    <CurrencyText value={statements.totalTrialCredit} />
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-xs text-slate-600">
                    {statements.isBalanced ? "₹0.00 Diff" : "Out of balance"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </CardContent>
        </Card>
      ) : null}

      {tab === "pnl" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Operating Revenue (Net of Credit Notes)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {statements.incomeLines
                .filter((l) => l.net_balance_inr !== 0)
                .map((l) => (
                  <div key={l.account_id} className="flex justify-between border-b border-slate-100 py-1.5">
                    <span>
                      <span className="font-mono text-xs text-slate-500">{l.account_code}</span> {l.account_name}
                    </span>
                    <span className="font-mono font-medium">
                      <CurrencyText value={l.normal_balance === "credit" ? l.net_balance_inr : -l.net_balance_inr} />
                    </span>
                  </div>
                ))}
              <div className="flex justify-between pt-2 font-semibold text-slate-900">
                <span>Total Net Income</span>
                <CurrencyText value={statements.totalIncomeInr} className="font-mono" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Operating & Direct Expenses</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {statements.expenseLines
                .filter((l) => l.net_balance_inr !== 0)
                .map((l) => (
                  <div key={l.account_id} className="flex justify-between border-b border-slate-100 py-1.5">
                    <span>
                      <span className="font-mono text-xs text-slate-500">{l.account_code}</span> {l.account_name}
                    </span>
                    <span className="font-mono font-medium">
                      <CurrencyText value={l.net_balance_inr} />
                    </span>
                  </div>
                ))}
              <div className="flex justify-between pt-2 font-semibold text-slate-900">
                <span>Total Expenses</span>
                <CurrencyText value={statements.totalExpenseInr} className="font-mono" />
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "bs" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
            <span className="font-semibold text-slate-700">
              Accounting Equation Check: Assets = Liabilities + Equity + Period Surplus
            </span>
            <Badge variant={Math.abs(bsCheckDiff) < 0.01 ? "success" : "warning"}>
              {Math.abs(bsCheckDiff) < 0.01 ? "Reconciled (₹0.00 Variance)" : `Diff ₹${bsCheckDiff.toFixed(2)}`}
            </Badge>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Assets</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {statements.assetLines
                  .filter((l) => l.net_balance_inr !== 0)
                  .map((l) => (
                    <div key={l.account_id} className="flex justify-between border-b border-slate-100 py-1.5">
                      <span>
                        <span className="font-mono text-xs text-slate-500">{l.account_code}</span> {l.account_name}
                      </span>
                      <CurrencyText value={l.net_balance_inr} className="font-mono font-medium" />
                    </div>
                  ))}
                <div className="flex justify-between pt-2 font-semibold text-slate-900">
                  <span>Total Assets</span>
                  <CurrencyText value={statements.totalAssetsInr} className="font-mono" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Liabilities & Equity</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {statements.liabilityLines
                  .filter((l) => l.net_balance_inr !== 0)
                  .map((l) => (
                    <div key={l.account_id} className="flex justify-between border-b border-slate-100 py-1.5">
                      <span>
                        <span className="font-mono text-xs text-slate-500">{l.account_code}</span> {l.account_name}
                      </span>
                      <CurrencyText value={l.net_balance_inr} className="font-mono font-medium" />
                    </div>
                  ))}
                {statements.equityLines
                  .filter((l) => l.net_balance_inr !== 0)
                  .map((l) => (
                    <div key={l.account_id} className="flex justify-between border-b border-slate-100 py-1.5">
                      <span>
                        <span className="font-mono text-xs text-slate-500">{l.account_code}</span> {l.account_name}
                      </span>
                      <CurrencyText value={l.net_balance_inr} className="font-mono font-medium" />
                    </div>
                  ))}
                <div className="flex justify-between border-b border-slate-100 py-1.5 text-emerald-700">
                  <span>Current Period Net Surplus / (Deficit)</span>
                  <CurrencyText value={statements.netSurplusInr} className="font-mono font-medium" />
                </div>
                <div className="flex justify-between pt-2 font-semibold text-slate-900">
                  <span>Total Liabilities & Equity</span>
                  <CurrencyText
                    value={statements.totalLiabilitiesInr + statements.totalEquityWithSurplusInr}
                    className="font-mono"
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "cf" ? (
        <Card>
          <CardHeader>
            <CardTitle>Cash & Bank Movements by Transaction Class</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {statements.cashByType.length === 0 ? (
              <p className="text-slate-500">No cash or bank transactions in the selected period.</p>
            ) : (
              statements.cashByType.map((c) => (
                <div
                  key={`${c.tx_type}-${c.direction}`}
                  className="flex justify-between border-b border-slate-100 py-2"
                >
                  <span className="font-medium uppercase text-slate-700">
                    {c.tx_type.replaceAll("_", " ")} ({c.direction})
                  </span>
                  <CurrencyText
                    value={c.amount_inr}
                    className={`font-mono font-semibold ${
                      c.direction === "inflow" ? "text-emerald-700" : "text-rose-700"
                    }`}
                  />
                </div>
              ))
            )}
            <div className="flex justify-between pt-3 font-semibold text-slate-900">
              <span>Net Cash Flow (Inflows ₹{statements.cashInflowsInr.toFixed(2)} - Outflows ₹{statements.cashOutflowsInr.toFixed(2)})</span>
              <CurrencyText value={statements.netCashFlowInr} className="font-mono" />
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
