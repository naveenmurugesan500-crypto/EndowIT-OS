import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  Clock,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Landmark,
  Receipt,
  Scale,
} from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAnyPermission } from "@/lib/auth/session";
import { listBankAccountsDetailed, listBankTransactions } from "@/modules/finance/banking/queries";
import { listJournalEntries } from "@/modules/finance/journals/queries";
import { listAccountsReceivableAging } from "@/modules/finance/payments/queries";
import {
  getFinancialStatements,
  listGstBranchSummaries,
} from "@/modules/finance/reports/queries";
import { computeNetGstSummary } from "@/modules/finance/utils";

export default async function FinanceDashboardPage() {
  await requireAnyPermission([
    "finance.reports.view",
    "finance.accounts.view",
    "finance.journals.view",
    "finance.invoices.view",
    "finance.payments.view",
    "finance.payables.view",
    "finance.expenses.view",
    "finance.banking.view",
    "finance.gst.view",
    "finance:read",
  ]);

  const [statements, bankAccounts, bankTx, arAging, gstRows, recentJournals] =
    await Promise.all([
      getFinancialStatements(),
      listBankAccountsDetailed(),
      listBankTransactions({ reconciled: "unreconciled" }),
      listAccountsReceivableAging(),
      listGstBranchSummaries(),
      listJournalEntries({ page: 1, pageSize: 8 }),
    ]);

  const totalBankCash = bankAccounts.reduce((s, a) => s + a.current_balance_inr, 0);
  const arBalance =
    statements.assetLines.find((l) => l.account_code === "1200")?.net_balance_inr ??
    arAging.buckets.total;
  const apBalance =
    statements.liabilityLines.find((l) => l.account_code === "2010")?.net_balance_inr ?? 0;

  const gstTotals = gstRows.reduce(
    (acc, r) => ({
      outC: acc.outC + r.output_cgst_inr,
      outS: acc.outS + r.output_sgst_inr,
      outI: acc.outI + r.output_igst_inr,
      inC: acc.inC + r.input_cgst_inr,
      inS: acc.inS + r.input_sgst_inr,
      inI: acc.inI + r.input_igst_inr,
    }),
    { outC: 0, outS: 0, outI: 0, inC: 0, inS: 0, inI: 0 }
  );
  const netGst = computeNetGstSummary({
    outputCgst: gstTotals.outC,
    outputSgst: gstTotals.outS,
    outputIgst: gstTotals.outI,
    inputCgst: gstTotals.inC,
    inputSgst: gstTotals.inS,
    inputIgst: gstTotals.inI,
  });

  const quickLinks = [
    { label: "Chart of Accounts", href: "/finance/accounts", icon: Scale },
    { label: "Journal Vouchers", href: "/finance/journals", icon: FileText },
    { label: "General Ledger", href: "/finance/ledger", icon: BookOpen },
    { label: "Student Invoices", href: "/finance/invoices", icon: Receipt },
    { label: "Payments & Refunds", href: "/finance/payments", icon: CreditCard },
    { label: "AR Aging", href: "/finance/receivables", icon: Clock },
    { label: "Vendors & AP", href: "/finance/payables", icon: Building2 },
    { label: "Bank & Cash", href: "/finance/banking", icon: Landmark },
    { label: "GST & Periods", href: "/finance/gst", icon: Scale },
    { label: "Financial Reports", href: "/finance/reports", icon: FileSpreadsheet },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance & Accounting ERP"
        description="Double-entry General Ledger, GST tax compliance, student tuition billing, fee collections, and live cash position."
        actions={
          <Badge variant={statements.isBalanced ? "success" : "danger"}>
            Trial Balance: {statements.isBalanced ? "Balanced (Dr = Cr)" : "Out of Balance"}
          </Badge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Cash & Bank Balance
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={totalBankCash} />
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {bankTx.length} unreconciled bank item(s)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Net Tuition & Misc Revenue
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">
              <CurrencyText value={statements.totalIncomeInr} />
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Net Surplus: <CurrencyText value={statements.netSurplusInr} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Student Receivables (AR 1200)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-700">
              <CurrencyText value={arBalance} />
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {arAging.rows.length} open invoice(s)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              AP & Net GST Liability
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={apBalance} />
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Net GST Payable: <CurrencyText value={netGst.netPositionInr} />
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Finance Modules</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 md:grid-cols-5">
          {quickLinks.map((q) => {
            const Icon = q.icon;
            return (
              <Link
                key={q.href}
                href={q.href}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50/50"
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  {q.label}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              </Link>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Posted Journals</CardTitle>
            <Link href="/finance/journals" className="text-xs font-medium text-blue-600 hover:underline">
              View All
            </Link>
          </CardHeader>
          <CardContent>
            {recentJournals.rows.length === 0 ? (
              <p className="text-sm text-slate-500">No journal vouchers posted yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentJournals.rows.map((je) => (
                  <div key={je.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          {je.entry_number}
                        </span>
                        <StatusBadge status={je.status} />
                      </div>
                      <p className="truncate text-xs text-slate-600">{je.description}</p>
                    </div>
                    <div className="text-right">
                      <CurrencyText
                        value={je.total_debit_inr}
                        className="font-mono text-xs font-semibold text-slate-900"
                      />
                      <div className="text-[11px] text-slate-500">
                        <DateTimeText value={je.entry_date} mode="date" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Bank & Cash Accounts</CardTitle>
            <Link href="/finance/banking" className="text-xs font-medium text-blue-600 hover:underline">
              Manage & Reconcile
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {bankAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm"
              >
                <div>
                  <div className="font-medium text-slate-900">{acc.name}</div>
                  <div className="text-xs text-slate-500">
                    {acc.branch_code} · {acc.account_kind.replaceAll("_", " ")}
                  </div>
                </div>
                <CurrencyText
                  value={acc.current_balance_inr}
                  className="font-mono text-sm font-semibold text-slate-900"
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
