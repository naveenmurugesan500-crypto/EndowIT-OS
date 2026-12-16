"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Building2, Save } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { saveOrganizationSettingsAction } from "@/modules/settings/actions";
import type { OrganizationSettingsRow } from "@/modules/notifications/email";

export function GeneralSettingsClient({
  initial,
  canManage,
}: {
  initial: OrganizationSettingsRow;
  canManage: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [form, setForm] = React.useState({
    companyLegalName: initial.company_legal_name,
    companyShortName: initial.company_short_name,
    companyGstin: initial.company_gstin ?? "",
    companyPan: initial.company_pan ?? "",
    companyAddress: initial.company_address,
    companyPhone: initial.company_phone ?? "",
    companyEmail: initial.company_email,
    companyWebsite: initial.company_website ?? "",
    defaultInvoiceTerms: initial.default_invoice_terms,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveOrganizationSettingsAction(form);
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: "ok",
      text: "Organization legal details and invoice defaults updated across PDFs.",
    });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="General Organization Settings"
        description="Configure academy legal identity, GSTIN/PAN, official address, and default invoice payment terms."
      />

      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Company & Statutory Profile (Appears on Payslips & Tax Invoices)
          </CardTitle>
          <CardDescription>
            Currency: {initial.default_currency} (₹) · Primary Timezone: {initial.primary_timezone}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="org-legal" className="text-sm font-medium text-slate-700">
                  Registered Legal Name
                </label>
                <Input
                  id="org-legal"
                  required
                  disabled={!canManage}
                  value={form.companyLegalName}
                  onChange={(e) => setForm((p) => ({ ...p, companyLegalName: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="org-short" className="text-sm font-medium text-slate-700">
                  Brand / Display Name
                </label>
                <Input
                  id="org-short"
                  required
                  disabled={!canManage}
                  value={form.companyShortName}
                  onChange={(e) => setForm((p) => ({ ...p, companyShortName: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="org-gstin" className="text-sm font-medium text-slate-700">
                  GSTIN (15 characters, optional)
                </label>
                <Input
                  id="org-gstin"
                  maxLength={15}
                  placeholder="29ABCDE1234F1Z5"
                  disabled={!canManage}
                  value={form.companyGstin}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, companyGstin: e.target.value.toUpperCase() }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="org-pan" className="text-sm font-medium text-slate-700">
                  Company PAN (optional)
                </label>
                <Input
                  id="org-pan"
                  maxLength={10}
                  placeholder="ABCDE1234F"
                  disabled={!canManage}
                  value={form.companyPan}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, companyPan: e.target.value.toUpperCase() }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="org-email" className="text-sm font-medium text-slate-700">
                  Billing & Official Email
                </label>
                <Input
                  id="org-email"
                  type="email"
                  required
                  disabled={!canManage}
                  value={form.companyEmail}
                  onChange={(e) => setForm((p) => ({ ...p, companyEmail: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="org-phone" className="text-sm font-medium text-slate-700">
                  Official Phone
                </label>
                <Input
                  id="org-phone"
                  disabled={!canManage}
                  value={form.companyPhone}
                  onChange={(e) => setForm((p) => ({ ...p, companyPhone: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="org-address" className="text-sm font-medium text-slate-700">
                  Registered Address
                </label>
                <Input
                  id="org-address"
                  required
                  disabled={!canManage}
                  value={form.companyAddress}
                  onChange={(e) => setForm((p) => ({ ...p, companyAddress: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="org-terms" className="text-sm font-medium text-slate-700">
                  Default Invoice Payment Terms
                </label>
                <Textarea
                  id="org-terms"
                  rows={3}
                  required
                  disabled={!canManage}
                  value={form.defaultInvoiceTerms}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, defaultInvoiceTerms: e.target.value }))
                  }
                />
              </div>
            </div>

            {canManage && (
              <div className="flex justify-end">
                <Button type="submit" disabled={saving}>
                  <Save className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  {saving ? "Saving..." : "Save General Settings"}
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
