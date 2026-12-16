"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, CreditCard, Plus } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BranchOption } from "@/modules/academics/branches/queries";
import {
  createVendorAction,
  createVendorBillAction,
  payVendorBillAction,
} from "@/modules/finance/payables/actions";
import type {
  VendorBillRecord,
  VendorPaymentRecord,
  VendorRecord,
} from "@/modules/finance/payables/queries";
import type { BankAccountOption } from "@/modules/finance/payments/queries";
import { computeGSTSplit, INDIAN_STATE_CODES } from "@/modules/finance/utils";

interface PayablesClientProps {
  vendors: VendorRecord[];
  bills: VendorBillRecord[];
  vendorPayments: VendorPaymentRecord[];
  branches: BranchOption[];
  expenseAccounts: Array<{ id: string; code: string; name: string }>;
  bankAccounts: BankAccountOption[];
  canManage: boolean;
}

export function PayablesClient({
  vendors,
  bills,
  vendorPayments,
  branches,
  expenseAccounts,
  bankAccounts,
  canManage,
}: PayablesClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [tab, setTab] = React.useState<"bills" | "vendors" | "payments">("bills");
  const [search, setSearch] = React.useState(searchParams.get("q") ?? "");

  const [vendorModalOpen, setVendorModalOpen] = React.useState(false);
  const [vBranchId, setVBranchId] = React.useState(branches[0]?.id ?? "");
  const [vName, setVName] = React.useState("");
  const [vCategory, setVCategory] = React.useState("utilities");
  const [vGstin, setVGstin] = React.useState("");
  const [vStateCode, setVStateCode] = React.useState("29");
  const [vEmail, setVEmail] = React.useState("");
  const [vPhone, setVPhone] = React.useState("");
  const [vAddress, setVAddress] = React.useState("");

  const [billModalOpen, setBillModalOpen] = React.useState(false);
  const [bBranchId, setBBranchId] = React.useState(branches[0]?.id ?? "");
  const [bVendorId, setBVendorId] = React.useState(vendors[0]?.id ?? "");
  const [bExpenseAcctId, setBExpenseAcctId] = React.useState(expenseAccounts[0]?.id ?? "");
  const [bDate, setBDate] = React.useState(getISTTodayISO());
  const [bDueDate, setBDueDate] = React.useState(getISTTodayISO());
  const [bSubtotal, setBSubtotal] = React.useState("");
  const [bGstType, setBGstType] = React.useState<"exempt" | "intra_state" | "inter_state">("intra_state");
  const [bTaxRate, setBTaxRate] = React.useState("18");
  const [bRef, setBRef] = React.useState("");
  const [bNotes, setBNotes] = React.useState("");

  const [payTarget, setPayTarget] = React.useState<VendorBillRecord | null>(null);
  const [pBankId, setPBankId] = React.useState(bankAccounts[0]?.id ?? "");
  const [pAmount, setPAmount] = React.useState("");
  const [pMethod, setPMethod] = React.useState<"bank_transfer" | "upi" | "cheque" | "cash" | "card">("bank_transfer");
  const [pDate, setPDate] = React.useState(getISTTodayISO());
  const [pRef, setPRef] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const billGstPreview = React.useMemo(
    () =>
      computeGSTSplit({
        amountInr: Number(bSubtotal || 0),
        taxRatePct: Number(bTaxRate || 0),
        taxMode: bGstType === "exempt" ? "exempt" : "exclusive",
        gstType: bGstType,
      }),
    [bSubtotal, bTaxRate, bGstType]
  );

  const branchVendors = React.useMemo(
    () => vendors.filter((v) => v.branch_id === bBranchId && v.is_active),
    [vendors, bBranchId]
  );

  const selectedVendorId = React.useMemo(
    () => (branchVendors.some((v) => v.id === bVendorId) ? bVendorId : branchVendors[0]?.id ?? ""),
    [branchVendors, bVendorId]
  );

  const totals = React.useMemo(() => {
    let apOpen = 0;
    let totalBilled = 0;
    for (const b of bills) {
      if (b.status !== "void") {
        totalBilled += b.total_inr;
        apOpen += b.balance_inr;
      }
    }
    return { apOpen, totalBilled, vendorCount: vendors.filter((v) => v.is_active).length };
  }, [bills, vendors]);

  const submitVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const stateObj = INDIAN_STATE_CODES.find((s) => s.code === vStateCode);
    setSaving(true);
    const res = await createVendorAction({
      branchId: vBranchId,
      name: vName,
      category: vCategory,
      gstin: vGstin,
      stateCode: vStateCode,
      stateName: stateObj?.name ?? "Karnataka",
      email: vEmail,
      phone: vPhone,
      address: vAddress,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setVendorModalOpen(false);
    setFeedback({ type: "ok", message: `Vendor ${res.data.vendorCode} registered.` });
    router.refresh();
  };

  const submitBill = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    const res = await createVendorBillAction({
      branchId: bBranchId,
      vendorId: selectedVendorId,
      expenseAccountId: bExpenseAcctId,
      billDate: bDate,
      dueDate: bDueDate,
      subtotalInr: Number(bSubtotal || 0),
      gstType: bGstType,
      taxRatePct: Number(bTaxRate || 0),
      vendorInvoiceRef: bRef,
      notes: bNotes,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setBillModalOpen(false);
    setFeedback({
      type: "ok",
      message: `Recorded vendor bill ${res.data.billNumber}. Expense, Input GST ITC, and AP Liability (2010) posted to GL.`,
    });
    router.refresh();
  };

  const submitPayBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setFormError(null);
    setSaving(true);
    const res = await payVendorBillAction({
      vendorBillId: payTarget.id,
      bankAccountId: pBankId,
      amountInr: Number(pAmount || 0),
      method: pMethod,
      paymentDate: pDate,
      referenceNo: pRef,
    });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error);
      return;
    }

    setPayTarget(null);
    setFeedback({
      type: "ok",
      message: `Paid vendor bill via ${res.data.paymentNumber}.`,
    });
    router.refresh();
  };

  const billColumns: DataTableColumn<VendorBillRecord>[] = [
    {
      key: "bill",
      header: "Bill #",
      cell: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">{row.bill_number}</span>
          <div className="text-xs text-slate-500">
            <DateTimeText value={row.bill_date} mode="date" /> · Due{" "}
            <DateTimeText value={row.due_date} mode="date" />
          </div>
        </div>
      ),
    },
    {
      key: "vendor",
      header: "Vendor & Expense GL",
      cell: (row) => (
        <div>
          <div className="font-medium text-slate-900">
            {row.vendor_name} ({row.vendor_code})
          </div>
          <div className="text-xs text-slate-500">
            {row.branch_code} · {row.expense_account_label}
          </div>
        </div>
      ),
    },
    {
      key: "itc",
      header: "Input Tax (ITC)",
      align: "right",
      cell: (row) => <CurrencyText value={row.tax_inr} className="font-mono text-xs" />,
    },
    {
      key: "total",
      header: "Bill Total",
      align: "right",
      cell: (row) => (
        <CurrencyText value={row.total_inr} className="font-mono text-sm font-semibold text-slate-900" />
      ),
    },
    {
      key: "balance",
      header: "Payable Due",
      align: "right",
      cell: (row) => (
        <CurrencyText
          value={row.balance_inr}
          className={
            row.balance_inr > 0
              ? "font-mono text-sm font-semibold text-amber-700"
              : "font-mono text-sm font-semibold text-emerald-700"
          }
        />
      ),
    },
    {
      key: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Action",
      align: "right",
      cell: (row) =>
        canManage && row.balance_inr > 0 && row.status !== "void" ? (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setPayTarget(row);
              const matchingBank =
                bankAccounts.find((b) => b.branch_id === row.branch_id) ?? bankAccounts[0];
              setPBankId(matchingBank?.id ?? "");
              setPAmount(String(row.balance_inr));
              setPDate(getISTTodayISO());
              setPRef("");
              setFormError(null);
            }}
          >
            <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
            Pay Bill
          </Button>
        ) : null,
    },
  ];

  const vendorColumns: DataTableColumn<VendorRecord>[] = [
    {
      key: "code",
      header: "Vendor",
      cell: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">{r.vendor_code}</span>{" "}
          <span className="font-medium text-slate-900">{r.name}</span>
          <div className="text-xs text-slate-500">
            {r.branch_code} · {r.state_name} ({r.state_code})
          </div>
        </div>
      ),
    },
    {
      key: "cat",
      header: "Category",
      cell: (r) => <Badge variant="default" className="uppercase">{r.category}</Badge>,
    },
    {
      key: "gstin",
      header: "GSTIN",
      cell: (r) => (
        <span className="font-mono text-xs text-slate-700">{r.gstin ?? "Unregistered"}</span>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      cell: (r) => <span className="text-xs text-slate-600">{r.phone || r.email || "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => <StatusBadge status={r.is_active ? "active" : "inactive"} />,
    },
  ];

  const paymentColumns: DataTableColumn<VendorPaymentRecord>[] = [
    {
      key: "num",
      header: "Payout #",
      cell: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold text-slate-900">{r.payment_number}</span>
          <div className="text-xs text-slate-500">
            <DateTimeText value={r.payment_date} mode="date" /> · {r.branch_code}
          </div>
        </div>
      ),
    },
    {
      key: "vendor",
      header: "Vendor & Bill",
      cell: (r) => (
        <div>
          <div className="font-medium text-slate-900">{r.vendor_name}</div>
          <div className="font-mono text-xs text-slate-500">{r.bill_number}</div>
        </div>
      ),
    },
    {
      key: "bank",
      header: "Paid From",
      cell: (r) => <span className="text-xs text-slate-700">{r.bank_account_name}</span>,
    },
    {
      key: "amt",
      header: "Amount Paid",
      align: "right",
      cell: (r) => (
        <CurrencyText value={r.amount_inr} className="font-mono text-sm font-semibold text-slate-900" />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendors & Accounts Payable"
        description="Manage academy suppliers, GST Input Tax Credit vendor bills, AP aging, and bank settlements."
        actions={
          canManage ? (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setVBranchId(branches[0]?.id ?? "");
                  setVName("");
                  setVGstin("");
                  setFormError(null);
                  setVendorModalOpen(true);
                }}
              >
                <Building2 className="h-4 w-4" aria-hidden="true" />
                Add Vendor
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const firstBranch = branches[0]?.id ?? "";
                  setBBranchId(firstBranch);
                  const firstVend = vendors.find((v) => v.branch_id === firstBranch) ?? vendors[0];
                  setBVendorId(firstVend?.id ?? "");
                  setBExpenseAcctId(expenseAccounts[0]?.id ?? "");
                  setBSubtotal("");
                  setBRef("");
                  setBNotes("");
                  setFormError(null);
                  setBillModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Record Vendor Bill
              </Button>
            </>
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
              Open Payables (AP 2010)
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-700">
              <CurrencyText value={totals.apOpen} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Total Billed Volume
            </p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
              <CurrencyText value={totals.totalBilled} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Active Vendors
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{totals.vendorCount}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={tab === "bills" ? "default" : "outline"}
          onClick={() => setTab("bills")}
        >
          Vendor Bills ({bills.length})
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tab === "vendors" ? "default" : "outline"}
          onClick={() => setTab("vendors")}
        >
          Vendors ({vendors.length})
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tab === "payments" ? "default" : "outline"}
          onClick={() => setTab("payments")}
        >
          Payout History ({vendorPayments.length})
        </Button>
      </div>

      {tab === "bills" ? (
        <DataTable
          caption="Accounts Payable Bills"
          columns={billColumns}
          rows={bills}
          rowKey={(r) => r.id}
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            if (!val) router.push(pathname);
          }}
          searchPlaceholder="Filter bills..."
          emptyMessage="No vendor bills recorded yet."
        />
      ) : tab === "vendors" ? (
        <DataTable
          caption="Vendor Directory"
          columns={vendorColumns}
          rows={vendors}
          rowKey={(r) => r.id}
          emptyMessage="No vendors registered yet."
        />
      ) : (
        <DataTable
          caption="Vendor Settlements"
          columns={paymentColumns}
          rows={vendorPayments}
          rowKey={(r) => r.id}
          emptyMessage="No vendor payouts recorded yet."
        />
      )}

      {/* Create Vendor Modal */}
      <ModalDialog
        open={vendorModalOpen}
        onClose={() => setVendorModalOpen(false)}
        title="Register Supplier / Vendor"
        description="Track supplier GSTIN, branch, and category for AP billing and Input Tax Credit."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={submitVendor} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="vnd-branch">Branch *</Label>
              <Select
                id="vnd-branch"
                required
                value={vBranchId}
                onChange={(e) => setVBranchId(e.target.value)}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="vnd-cat">Category *</Label>
              <Select
                id="vnd-cat"
                value={vCategory}
                onChange={(e) => setVCategory(e.target.value)}
              >
                <option value="rent">Rent & Facility</option>
                <option value="utilities">Utilities & Telecom</option>
                <option value="marketing">Marketing & Ads</option>
                <option value="software">Software & Cloud</option>
                <option value="equipment">Lab Equipment</option>
                <option value="trainers">Trainers & Faculty</option>
                <option value="office_supplies">Office Supplies</option>
                <option value="travel">Travel</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="vnd-name">Legal / Trade Name *</Label>
            <Input
              id="vnd-name"
              required
              minLength={2}
              value={vName}
              onChange={(e) => setVName(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="vnd-gstin">GSTIN (15-Char Optional)</Label>
              <Input
                id="vnd-gstin"
                placeholder="29ABCDE1234F1Z5"
                value={vGstin}
                onChange={(e) => setVGstin(e.target.value.toUpperCase())}
              />
            </div>
            <div>
              <Label htmlFor="vnd-state">Supplier State *</Label>
              <Select
                id="vnd-state"
                value={vStateCode}
                onChange={(e) => setVStateCode(e.target.value)}
              >
                {INDIAN_STATE_CODES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="vnd-phone">Phone</Label>
              <Input id="vnd-phone" value={vPhone} onChange={(e) => setVPhone(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="vnd-email">Email</Label>
              <Input id="vnd-email" type="email" value={vEmail} onChange={(e) => setVEmail(e.target.value)} />
            </div>
          </div>
          <div>
            <Label htmlFor="vnd-address">Address</Label>
            <Textarea id="vnd-address" rows={2} value={vAddress} onChange={(e) => setVAddress(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setVendorModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Vendor"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Record Vendor Bill Modal */}
      <ModalDialog
        open={billModalOpen}
        onClose={() => setBillModalOpen(false)}
        title="Record Supplier Bill (AP Accrual)"
        description="Posts Expense Debit + Input GST ITC Debit against Accounts Payable (2010) Credit."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={submitBill} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="bill-branch">Branch *</Label>
              <Select
                id="bill-branch"
                required
                value={bBranchId}
                onChange={(e) => {
                  setBBranchId(e.target.value);
                  const first = vendors.find((v) => v.branch_id === e.target.value);
                  setBVendorId(first?.id ?? "");
                }}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="bill-vendor">Vendor *</Label>
              <Select
                id="bill-vendor"
                required
                value={selectedVendorId}
                onChange={(e) => setBVendorId(e.target.value)}
              >
                <option value="">Select vendor...</option>
                {branchVendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.vendor_code})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="bill-acct">Expense GL Account *</Label>
              <Select
                id="bill-acct"
                required
                value={bExpenseAcctId}
                onChange={(e) => setBExpenseAcctId(e.target.value)}
              >
                {expenseAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="bill-date">Bill Date *</Label>
              <Input id="bill-date" type="date" required value={bDate} onChange={(e) => setBDate(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="bill-due">Due Date *</Label>
              <Input id="bill-due" type="date" required value={bDueDate} onChange={(e) => setBDueDate(e.target.value)} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="bill-sub">Taxable Subtotal (₹) *</Label>
              <Input
                id="bill-sub"
                type="number"
                required
                min="1"
                step="0.01"
                value={bSubtotal}
                onChange={(e) => setBSubtotal(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="bill-gst">Input GST Type</Label>
              <Select
                id="bill-gst"
                value={bGstType}
                onChange={(e) => setBGstType(e.target.value as typeof bGstType)}
              >
                <option value="intra_state">Intra-State (CGST+SGST ITC)</option>
                <option value="inter_state">Inter-State (IGST ITC)</option>
                <option value="exempt">Exempt / Non-GST</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="bill-rate">GST Rate (%)</Label>
              <Input
                id="bill-rate"
                type="number"
                min="0"
                max="28"
                value={bTaxRate}
                onChange={(e) => setBTaxRate(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            Preview: Expense <CurrencyText value={billGstPreview.subtotalInr} /> + ITC{" "}
            <CurrencyText value={billGstPreview.taxInr} /> = AP Credit{" "}
            <strong><CurrencyText value={billGstPreview.totalInr} /></strong>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="bill-ref">Supplier Invoice Ref</Label>
              <Input id="bill-ref" value={bRef} onChange={(e) => setBRef(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="bill-notes">Notes</Label>
              <Input id="bill-notes" value={bNotes} onChange={(e) => setBNotes(e.target.value)} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setBillModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !selectedVendorId}>
              {saving ? "Posting..." : "Post Vendor Bill"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Pay Vendor Bill Modal */}
      <ModalDialog
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={payTarget ? `Pay Bill ${payTarget.bill_number}` : "Pay Vendor Bill"}
        description={payTarget ? `Settle Accounts Payable to ${payTarget.vendor_name}.` : undefined}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={submitPayBill} className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="vp-amt">Payout Amount (Max ₹{payTarget?.balance_inr.toFixed(2)}) *</Label>
              <Input
                id="vp-amt"
                type="number"
                required
                min="0.01"
                max={payTarget?.balance_inr}
                step="0.01"
                value={pAmount}
                onChange={(e) => setPAmount(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="vp-date">Payment Date *</Label>
              <Input id="vp-date" type="date" required value={pDate} onChange={(e) => setPDate(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="vp-bank">Paid From Account *</Label>
              <Select id="vp-bank" required value={pBankId} onChange={(e) => setPBankId(e.target.value)}>
                {bankAccounts.map((b) => (
                  <option key={b.id} value={b.id}>
                    [{b.branch_code}] {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="vp-method">Method *</Label>
              <Select id="vp-method" value={pMethod} onChange={(e) => setPMethod(e.target.value as typeof pMethod)}>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
                <option value="card">Corporate Card</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="vp-ref">UTR / Cheque Reference</Label>
            <Input id="vp-ref" value={pRef} onChange={(e) => setPRef(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <Button type="button" variant="outline" onClick={() => setPayTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Paying..." : "Record Vendor Payout"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
