"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CreditCard, Download, Mail, Printer } from "lucide-react";
import { CurrencyText } from "@/components/shared/CurrencyText";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { sendInvoiceEmailAction } from "@/modules/finance/invoices/actions";
import type { OrganizationSettingsRow } from "@/modules/notifications/email";

interface InvoiceDetailClientProps {
  detail: {
    invoice: {
      id: string;
      invoice_number: string;
      branch_name: string;
      branch_address: string | null;
      branch_gstin: string | null;
      student_id: string;
      student_code: string;
      student_name: string;
      invoice_type: string;
      sac_code: string;
      tax_mode: string;
      gst_type: string;
      issue_date: string;
      due_date: string;
      subtotal_inr: number;
      discount_inr: number;
      cgst_inr: number;
      sgst_inr: number;
      igst_inr: number;
      tax_inr: number;
      total_inr: number;
      paid_inr: number;
      credited_inr: number;
      balance_inr: number;
      status: string;
      place_of_supply_state: string | null;
      student_gstin: string | null;
      payment_terms: string | null;
      customer_name: string | null;
      customer_email: string | null;
      customer_phone: string | null;
      notes: string | null;
      void_reason: string | null;
      items: Array<{
        id: string;
        description: string;
        sac_code: string;
        quantity: number;
        unit_price_inr: number;
        discount_inr: number;
        taxable_inr: number;
        tax_rate_pct: number;
        tax_inr: number;
        line_total_inr: number;
      }>;
    };
    payments: Array<{
      allocation_id: string;
      allocated_inr: number;
      receipt_number: string;
      payment_date: string;
      payment_mode: string;
      reference_no: string | null;
      status: string;
    }>;
    creditNotes: Array<{
      id: string;
      credit_note_number: string;
      issue_date: string;
      total_inr: number;
      reason: string;
    }>;
    emailLogs: Array<{
      id: string;
      recipient_email: string | null;
      status: string;
      attempts: number;
      error_message: string | null;
      sent_at: string | null;
      last_attempt_at: string;
    }>;
  };
  org: OrganizationSettingsRow;
  canCollect: boolean;
  canEmail: boolean;
}

export function InvoiceDetailClient({
  detail,
  org,
  canCollect,
  canEmail,
}: InvoiceDetailClientProps) {
  const router = useRouter();
  const { invoice, payments, creditNotes, emailLogs } = detail;
  const [sendingEmail, setSendingEmail] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleSendEmail = async () => {
    setSendingEmail(true);
    setFeedback(null);
    const res = await sendInvoiceEmailAction({ invoiceId: invoice.id });
    setSendingEmail(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: res.data.status === "sent" || res.data.status === "already_sent" ? "ok" : "err",
      text: res.data.message,
    });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Tax Invoice ${invoice.invoice_number}`}
        description={`${invoice.student_name} (${invoice.student_code}) · ${invoice.branch_name}`}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <a
              href={`/api/finance/invoices/${invoice.id}/pdf`}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download PDF
            </a>
            <Button type="button" variant="outline" onClick={() => window.print()}>
              <Printer className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Print
            </Button>
            {canEmail && invoice.status !== "void" && invoice.status !== "draft" && (
              <Button
                type="button"
                variant="outline"
                disabled={sendingEmail}
                onClick={handleSendEmail}
              >
                <Mail className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {sendingEmail ? "Sending..." : "Email Invoice"}
              </Button>
            )}
            {canCollect && invoice.balance_inr > 0 && invoice.status !== "void" && (
              <Link
                href={`/finance/payments?studentId=${invoice.student_id}&invoiceId=${invoice.id}`}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                Record Payment
              </Link>
            )}
            <Link
              href="/finance/invoices"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              All Invoices
            </Link>
          </div>
        }
      />

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm print:hidden ${
            feedback.type === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Printable Tax Invoice Sheet */}
      <Card className="overflow-hidden border-slate-300 shadow-sm">
        <div className="bg-slate-900 px-6 py-5 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold">{org.company_legal_name}</h2>
              <p className="mt-1 text-xs text-slate-300">
                {invoice.branch_address || org.company_address}
              </p>
              <p className="mt-0.5 text-xs text-slate-300">
                GSTIN: {invoice.branch_gstin || org.company_gstin || "Unregistered"} · Email:{" "}
                {org.company_email}
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs font-semibold uppercase tracking-widest text-blue-300">
                TAX INVOICE
              </div>
              <div className="mt-1 font-mono text-lg font-bold">{invoice.invoice_number}</div>
              <div className="mt-1">
                <StatusBadge status={invoice.status} />
              </div>
            </div>
          </div>
        </div>

        <CardContent className="space-y-6 p-6">
          <div className="grid gap-6 border-b border-slate-200 pb-5 sm:grid-cols-2">
            <div className="space-y-1 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Bill To
              </p>
              <p className="font-semibold text-slate-900">
                {invoice.customer_name || invoice.student_name} ({invoice.student_code})
              </p>
              <p className="text-slate-600">
                {[invoice.customer_phone, invoice.customer_email].filter(Boolean).join(" · ") ||
                  "Registered Academy Student"}
              </p>
              <p className="text-xs text-slate-500">
                Place of Supply: {invoice.place_of_supply_state ?? "Karnataka"} · GSTIN:{" "}
                {invoice.student_gstin ?? "Unregistered"}
              </p>
            </div>
            <div className="space-y-1.5 text-sm sm:text-right">
              <div>
                <span className="text-slate-500">Invoice Type: </span>
                <span className="font-medium uppercase text-slate-900">{invoice.invoice_type}</span>
              </div>
              <div>
                <span className="text-slate-500">Issue Date: </span>
                <DateTimeText value={invoice.issue_date} mode="date" />
              </div>
              <div>
                <span className="text-slate-500">Due Date: </span>
                <DateTimeText value={invoice.due_date} mode="date" />
              </div>
              <div>
                <span className="text-slate-500">Tax Mode: </span>
                <span className="font-medium capitalize text-slate-900">
                  {invoice.tax_mode} · {invoice.gst_type.replace("_", " ")}
                </span>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 text-left">Description</th>
                  <th className="px-3 py-2.5 text-left">SAC</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Unit Price</th>
                  <th className="px-3 py-2.5 text-right">Discount</th>
                  <th className="px-3 py-2.5 text-right">Taxable</th>
                  <th className="px-3 py-2.5 text-right">GST</th>
                  <th className="px-3 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoice.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{item.description}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{item.sac_code}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs">{item.quantity}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs">
                      <CurrencyText value={item.unit_price_inr} />
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-500">
                      <CurrencyText value={item.discount_inr} />
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs">
                      <CurrencyText value={item.taxable_inr} />
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs">
                      <CurrencyText value={item.tax_inr} /> ({item.tax_rate_pct}%)
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold text-slate-900">
                      <CurrencyText value={item.line_total_inr} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-2 text-xs text-slate-600">
              <p className="font-semibold uppercase tracking-wider text-slate-500">
                Payment Terms & Notes
              </p>
              <p>{invoice.payment_terms || org.default_invoice_terms}</p>
              {invoice.notes && <p className="text-slate-500">Notes: {invoice.notes}</p>}
              {invoice.void_reason && (
                <p className="font-medium text-rose-600">Void Reason: {invoice.void_reason}</p>
              )}
            </div>

            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Taxable Subtotal</span>
                <CurrencyText value={invoice.subtotal_inr} className="font-mono" />
              </div>
              {invoice.discount_inr > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Line Discounts</span>
                  <CurrencyText value={invoice.discount_inr} className="font-mono" />
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">CGST / SGST</span>
                <CurrencyText value={invoice.cgst_inr + invoice.sgst_inr} className="font-mono" />
              </div>
              {invoice.igst_inr > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">IGST</span>
                  <CurrencyText value={invoice.igst_inr} className="font-mono" />
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900">
                <span>Invoice Total</span>
                <CurrencyText value={invoice.total_inr} className="font-mono" />
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Amount Paid</span>
                <CurrencyText value={invoice.paid_inr} className="font-mono" />
              </div>
              {invoice.credited_inr > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span>Credit Notes Applied</span>
                  <CurrencyText value={invoice.credited_inr} className="font-mono" />
                </div>
              )}
              <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold text-blue-900">
                <span>Balance Due</span>
                <CurrencyText value={invoice.balance_inr} className="font-mono" />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Payment Allocations & Email Delivery History */}
      <div className="grid gap-6 lg:grid-cols-2 print:hidden">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Payment Receipts & Credit Notes ({payments.length + creditNotes.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {payments.length === 0 && creditNotes.length === 0 ? (
              <p className="text-slate-500">No payments or credit notes allocated yet.</p>
            ) : (
              <>
                {payments.map((p) => (
                  <div
                    key={p.allocation_id}
                    className="flex items-center justify-between rounded border border-slate-100 p-2"
                  >
                    <div>
                      <span className="font-mono font-semibold text-slate-900">
                        {p.receipt_number}
                      </span>{" "}
                      · <DateTimeText value={p.payment_date} mode="date" /> ({p.payment_mode})
                    </div>
                    <CurrencyText value={p.allocated_inr} className="font-mono font-semibold text-emerald-700" />
                  </div>
                ))}
                {creditNotes.map((cn) => (
                  <div
                    key={cn.id}
                    className="flex items-center justify-between rounded border border-amber-100 bg-amber-50/40 p-2"
                  >
                    <div>
                      <span className="font-mono font-semibold text-amber-900">
                        {cn.credit_note_number}
                      </span>{" "}
                      · {cn.reason}
                    </div>
                    <CurrencyText value={cn.total_inr} className="font-mono font-semibold text-amber-800" />
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Email Delivery History ({emailLogs.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {emailLogs.length === 0 ? (
              <p className="text-slate-500">Invoice has not been emailed yet.</p>
            ) : (
              emailLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-100 p-2"
                >
                  <div>
                    <div className="font-medium text-slate-900">
                      {log.recipient_email ?? "Missing email"} ({log.attempts} attempt)
                    </div>
                    {log.error_message && (
                      <div className="text-rose-600">{log.error_message}</div>
                    )}
                  </div>
                  <StatusBadge status={log.status} />
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
