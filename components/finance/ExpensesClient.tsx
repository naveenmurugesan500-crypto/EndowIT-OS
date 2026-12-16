"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Plus, XCircle } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BranchOption } from "@/modules/academics/branches/queries";
import {
  approveAndPayExpenseAction,
  createExpenseAction,
  rejectExpenseAction,
} from "@/modules/finance/payables/actions";
import type { ExpenseRecord, VendorRecord } from "@/modules/finance/payables/queries";
import type { BankAccountOption } from "@/modules/finance/payments/queries";
import { computeGSTSplit } from "@/modules/finance/utils";

interface ExpensesClientProps {
  rows: ExpenseRecord[];
  branches: BranchOption[];
  vendors: VendorRecord[];
  expenseAccounts: Array<{ id: string; code: string; name: string }>;
  bankAccounts: BankAccountOption[];
  canManage: boolean;
  canApprove: boolean;
}

export function ExpensesClient({
  rows,
  branches,
  vendors,
  expenseAccounts,
  bankAccounts,
  canManage,
  canApprove,
}: ExpensesClientProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");

  const [createOpen, setCreateOpen] = React.useState(false);
  const [branchId, setBranchId] = React.useState(branches[0]?.id ?? "");
  const [expenseDate, setExpenseDate] = React.useState(getISTTodayISO());
  const [category, setCategory] = React.useState("marketing");
  const [vendorId, setVendorId] = React.useState("");
  const [vendorName, setVendorName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [subtotalInr, setSubtotalInr] = React.useState("");
  const [gstType, setGstType] = React.useState<"exempt" | "intra_state" | "inter_state">("intra_state");
  const [taxRatePct, setTaxRatePct] = React.useState("18");
  const [paymentMethod, setPaymentMethod] = React.useState<"upi" | "bank_transfer" | "card" | "cash" | "cheque">("bank_transfer");
  const [referenceNo, setReferenceNo] = React.useState("");

  const [approveTarget, setApproveTarget] = React.useState<ExpenseRecord | null>(null);
  const [approveBankId, setApproveBankId] = React.useState(bankAccounts[0]?.id ?? "");
  const [approveAcctId, setApproveAcctId] = React.useState(expenseAccounts[0]?.id ?? "");

  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const taxPreview = React.useMemo(
    () =>
      computeGSTSplit({
        amountInr: Number(subtotalInr || 0),
        taxRatePct: Number(taxRatePct || 0),
        taxMode: gstType === "exempt" ? "exempt" : "exclusive",
        gstType,
      }),
    [subtotalInr, taxRatePct, gstType]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (r.expense_number ?? "").toLowerCase().includes(q) ||
        r.vendor_name.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q)
      );
    });
  }, [rows, search, statusFilter]);

  const summary = React.useMemo(() => {
    let paid = 0;
    let pending = 0;
    let itc = 0;
    for (const r of rows) {
      if (r.status === "paid") {
        paid += r.amount_inr;
        itc += r.tax_inr;
      } else if (r.status === "pending") {
        pending += r.amount_inr;
      }
    }
    return { paid, pending, itc };
  }, [rows]);

  const submitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await createExpenseAction({
      branchId,
      expenseDate,
      category,
      vendorId: vendorId || null,
      vendorName,
      description,
      subtotalInr: Number(subtotalInr || 0),
      gstType,
      taxRatePct: Number(taxRatePct || 0),
      paymentMethod,
      referenceNo,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setCreateOpen(false);
    setFeedback({
      type: "ok",
      message: `Submitted expense ${res.data.expenseNumber} for approval & GL posting.`,
    });
    router.refresh();
  };

  const submitApprovePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    setFormError(null);
    setSaving(true);
    const res = await approveAndPayExpenseAction({
      expenseId: approveTarget.id,
      bankAccountId: approveBankId,
      expenseAccountId: approveAcctId,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setApproveTarget(null);
    setFeedback({
      type: "ok",
      message: `Approved & posted ${res.data.expenseNumber} to Expense GL, Input GST ITC, and Bank Account.`,
    });
    router.refresh();
  };

  const handleReject = async (row: ExpenseRecord) => {
    setFeedback(null);
    const res = await rejectExpenseAction(row.id);
    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }
    setFeedback({ type: "ok", message: `Expense ${row.expense_number ?? ""} rejected.` });
    router.refresh();
  };

  const columns: DataTableColumn<ExpenseRecord>[] = [
    {
      key: "exp",
      header: "Expense #",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">
            {row.expense_number ?? "EXP"}
          </span>
          <div className="text-xs text-slate-500">
            <DateTimeText value={row.expense_date} mode="date" /> · {row.branch_code}
          </div>
        </div>
      ),
    },
    {
      key: "vendor",
      header: "Payee & Particulars",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.vendor_name}</div>
          <p className="line-clamp-1 max-w-md text-xs text-slate-500">{row.description}</p>
        </div>
      ),
    },
    {
      key: "cat",
      header: "Category",
      cell: (row) => <Badge variant="default" className="uppercase">{row.category}</Badge>,
    },
    {
      key: "tax",
      header: "GST ITC",
      align: "right",
      cell: (row) => <CurrencyText value={row.tax_inr} className="font-mono text-xs" />,
    },
    {
      key: "amount",
      header: "Total",
      align: "right",
      cell: (row) => (
        <CurrencyText value={row.amount_inr} className="font-mono text-sm font-semibold text-slate-900" />
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      cell: (row) =>
        canApprove && row.status === "pending" ? (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setApproveTarget(row);
                const brBank =
                  bankAccounts.find((b) => b.branch_id === row.branch_id) ?? bankAccounts[0];
                setApproveBankId(brBank?.id ?? "");
                setApproveAcctId(expenseAccounts[0]?.id ?? "");
                setFormError(null);
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Approve & Post
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleReject(row)}
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Reject
            </Button>
          </div>
        ) : row.expense_account_label ? (
          <span className="text-xs text-slate-500">{row.expense_account_label}</span>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operating Expenses & ITC"
        description="Submit branch operating costs with optional GST Input Tax Credit, enforce approval workflow, and post to General Ledger."
        actions={
          canManage ? (
            <Button
              type="button"
              onClick={() => {
                setBranchId(branches[0]?.id ?? "");
                setExpenseDate(getISTTodayISO());
                setVendorId("");
                setVendorName("");
                setDescription("");
                setSubtotalInr("");
                setFormError(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Submit Expense
            </Button>
          ) : null
        }
      />

      {feedback ? (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Posted Paid Expenses
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={summary.paid} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Pending Approval
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-700">
              <CurrencyText value={summary.pending} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Eligible Input GST ITC
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">
              <CurrencyText value={summary.itc} />
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["all", "pending", "paid", "rejected"] as const).map((s) => (
          <Button
            key={s}
            type="button"
            size="sm"
            variant={statusFilter === s ? "default" : "outline"}
            onClick={() => setStatusFilter(s)}
          >
            {s === "all" ? "All Statuses" : s.charAt(0).toUpperCase() + s.slice(1)}
          </Button>
        ))}
      </div>

      <DataTable
        caption="Academy Operating Expenses"
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search expense #, payee, or description..."
        emptyMessage="No operating expenses recorded yet."
      />

      {/* Submit Expense Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Submit Operating Expense"
        description="Creates a pending expense claim that posts to GL upon Finance/Manager approval."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={submitExpense} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="exp-branch">Branch *</Label>
              <Select id="exp-branch" required value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="exp-date">Expense Date *</Label>
              <Input id="exp-date" type="date" required value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="exp-cat">Category *</Label>
              <Select id="exp-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="marketing">Marketing & Ads</option>
                <option value="rent">Campus Rent</option>
                <option value="utilities">Utilities & Internet</option>
                <option value="software">Software & SaaS</option>
                <option value="trainers">Faculty / Trainers</option>
                <option value="salaries">Staff Salaries</option>
                <option value="equipment">Equipment</option>
                <option value="office_supplies">Office Supplies</option>
                <option value="travel">Travel</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="exp-vend-opt">Registered Vendor (Optional)</Label>
              <Select
                id="exp-vend-opt"
                value={vendorId}
                onChange={(e) => {
                  const id = e.target.value;
                  setVendorId(id);
                  const found = vendors.find((v) => v.id === id);
                  if (found) setVendorName(found.name);
                }}
              >
                <option value="">One-off Payee</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.vendor_code})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="exp-payee">Payee / Vendor Name *</Label>
              <Input
                id="exp-payee"
                required
                minLength={2}
                placeholder="e.g. Meta Platforms Ireland / ACT Fibernet"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="exp-desc">Description *</Label>
            <Input
              id="exp-desc"
              required
              minLength={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <Label htmlFor="exp-sub">Base Amount (₹) *</Label>
              <Input
                id="exp-sub"
                type="number"
                required
                min="1"
                step="0.01"
                value={subtotalInr}
                onChange={(e) => setSubtotalInr(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="exp-gst">GST Type</Label>
              <Select id="exp-gst" value={gstType} onChange={(e) => setGstType(e.target.value as typeof gstType)}>
                <option value="intra_state">Intra-State (ITC)</option>
                <option value="inter_state">Inter-State (IGST)</option>
                <option value="exempt">Exempt</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="exp-rate">GST Rate (%)</Label>
              <Input
                id="exp-rate"
                type="number"
                min="0"
                max="28"
                value={taxRatePct}
                onChange={(e) => setTaxRatePct(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="exp-method">Pay Method</Label>
              <Select id="exp-method" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
              </Select>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            Preview: Base <CurrencyText value={taxPreview.subtotalInr} /> + GST ITC{" "}
            <CurrencyText value={taxPreview.taxInr} /> = Total{" "}
            <strong><CurrencyText value={taxPreview.totalInr} /></strong>
          </div>
          <div>
            <Label htmlFor="exp-ref">Bill / UTR Reference</Label>
            <Input id="exp-ref" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Submitting..." : "Submit Expense"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Approve & Post Expense Modal */}
      <ModalDialog
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title={approveTarget ? `Approve & Post ${approveTarget.expense_number ?? "Expense"}` : "Approve Expense"}
        description="Assign the Expense GL head and paying Bank/Cash account to commit to General Ledger."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={submitApprovePay} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div>
            <Label htmlFor="app-acct">Debit Expense GL Account *</Label>
            <Select id="app-acct" required value={approveAcctId} onChange={(e) => setApproveAcctId(e.target.value)}>
              {expenseAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="app-bank">Credit Paying Bank / Cash Account *</Label>
            <Select id="app-bank" required value={approveBankId} onChange={(e) => setApproveBankId(e.target.value)}>
              {bankAccounts.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.branch_code}] {b.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setApproveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Posting..." : "Approve & Post GL"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
