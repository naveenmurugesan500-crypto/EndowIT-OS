"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle } from "lucide-react";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGES } from "@/modules/crm/constants";
import {
  checkDuplicatePhoneAction,
  createLeadAction,
  updateLeadAction,
  type DuplicatePhoneMatch,
} from "@/modules/crm/leads/actions";
import { createLeadSchema, updateLeadSchema, type CreateLeadInput, type UpdateLeadInput } from "@/modules/crm/leads/schemas";
import type { LeadFormOptions, LeadRow } from "@/modules/crm/leads/queries";

interface LeadFormModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
  options: LeadFormOptions;
  canAssign: boolean;
  currentUserId: string;
  editingLead?: LeadRow | null;
}

export function LeadFormModal({
  open,
  onClose,
  onSuccess,
  options,
  canAssign,
  currentUserId,
  editingLead,
}: LeadFormModalProps) {
  const isEdit = Boolean(editingLead);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [dupWarning, setDupWarning] = React.useState<DuplicatePhoneMatch | null>(null);

  const form = useForm<CreateLeadInput & { leadId?: string; stage?: string }>({
    resolver: zodResolver(isEdit ? updateLeadSchema : createLeadSchema) as never,
    defaultValues: {
      fullName: "",
      phone: "",
      email: "",
      city: "",
      interestedCourseId: "",
      sourceId: "",
      source: "manual",
      campaignId: "",
      adsetName: "",
      adName: "",
      assignedTo: canAssign ? "" : currentUserId,
      priority: "medium",
      expectedValueInr: 0,
      notes: "",
    },
  });

  React.useEffect(() => {
    if (editingLead) {
      form.reset({
        leadId: editingLead.id,
        fullName: editingLead.full_name,
        phone: editingLead.phone,
        email: editingLead.email ?? "",
        city: editingLead.city ?? "",
        interestedCourseId: editingLead.interested_course_id ?? "",
        sourceId: editingLead.source_id ?? "",
        source: editingLead.source,
        campaignId: editingLead.campaign_id ?? "",
        adsetName: editingLead.adset_name ?? "",
        adName: editingLead.ad_name ?? "",
        assignedTo: editingLead.assigned_to ?? "",
        priority: (editingLead.priority as "low" | "medium" | "high") ?? "medium",
        expectedValueInr: editingLead.expected_value_inr ?? 0,
        notes: editingLead.notes ?? "",
        stage: editingLead.stage,
      });
    } else {
      form.reset({
        fullName: "",
        phone: "",
        email: "",
        city: "",
        interestedCourseId: "",
        sourceId: "",
        source: "manual",
        campaignId: "",
        adsetName: "",
        adName: "",
        assignedTo: canAssign ? "" : currentUserId,
        priority: "medium",
        expectedValueInr: 0,
        notes: "",
      });
    }
  }, [editingLead, open, canAssign, currentUserId, form]);

  const handlePhoneBlur = async (phoneValue: string) => {
    if (!phoneValue || phoneValue.trim().length < 7) {
      setDupWarning(null);
      return;
    }
    const res = await checkDuplicatePhoneAction(phoneValue, editingLead?.id);
    if (res.ok && res.data.exists) {
      setDupWarning(res.data);
    } else {
      setDupWarning(null);
    }
  };

  const onSubmit = async (values: CreateLeadInput & { leadId?: string; stage?: string }) => {
    setServerError(null);
    if (isEdit && editingLead) {
      const res = await updateLeadAction({
        ...(values as UpdateLeadInput),
        leadId: editingLead.id,
        stage: values.stage ?? editingLead.stage,
      });
      if (!res.ok) {
        setServerError(res.error);
        return;
      }
      onSuccess(`Updated lead ${editingLead.lead_code} (${values.fullName}).`);
      onClose();
    } else {
      const res = await createLeadAction(values);
      if (!res.ok) {
        setServerError(res.error);
        return;
      }
      onSuccess(`Created lead ${res.data.leadCode} for ${values.fullName}.`);
      onClose();
    }
  };

  const handleClose = () => {
    setServerError(null);
    setDupWarning(null);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      title={isEdit ? `Edit Lead · ${editingLead?.lead_code}` : "Create New Lead"}
      description={
        isEdit
          ? "Original campaign attribution is preserved automatically."
          : "Mobile numbers are normalized (+91) to prevent duplicate active leads."
      }
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError ? (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
          >
            {serverError}
          </div>
        ) : null}

        {dupWarning?.exists ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              Duplicate mobile detected: <strong>{dupWarning.fullName}</strong> (
              {dupWarning.leadCode}) already uses <strong>{dupWarning.normalizedPhone}</strong>.
            </span>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="lead-full-name">
              Full Name <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="lead-full-name"
              autoFocus
              autoComplete="name"
              required
              aria-invalid={form.formState.errors.fullName ? "true" : undefined}
              {...form.register("fullName")}
            />
            {form.formState.errors.fullName ? (
              <p className="text-xs text-rose-600">{form.formState.errors.fullName.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-phone">
              Mobile Number <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="lead-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+91 98765 43210"
              required
              aria-invalid={form.formState.errors.phone ? "true" : undefined}
              {...form.register("phone", {
                onBlur: (e) => void handlePhoneBlur(e.target.value),
              })}
            />
            {form.formState.errors.phone ? (
              <p className="text-xs text-rose-600">{form.formState.errors.phone.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-email">Email</Label>
            <Input
              id="lead-email"
              type="email"
              autoComplete="email"
              {...form.register("email")}
            />
            {form.formState.errors.email ? (
              <p className="text-xs text-rose-600">{form.formState.errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-city">City</Label>
            <Input id="lead-city" autoComplete="address-level2" {...form.register("city")} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-course">Interested Course</Label>
            <Select id="lead-course" {...form.register("interestedCourseId")}>
              <option value="">Select course...</option>
              {options.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-source">Lead Source</Label>
            <Select id="lead-source" {...form.register("source")}>
              {LEAD_SOURCES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-campaign">Campaign</Label>
            <Select id="lead-campaign" {...form.register("campaignId")}>
              <option value="">None / Direct</option>
              {options.campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-priority">Priority</Label>
            <Select id="lead-priority" {...form.register("priority")}>
              {LEAD_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-adset">Ad Set Name</Label>
            <Input id="lead-adset" placeholder="Optional ad set" {...form.register("adsetName")} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-ad">Ad Name</Label>
            <Input id="lead-ad" placeholder="Optional ad creative" {...form.register("adName")} />
          </div>

          {!isEdit ? (
            <div className="space-y-1.5">
              <Label htmlFor="lead-assignee">Assign Counsellor</Label>
              <Select
                id="lead-assignee"
                disabled={!canAssign}
                {...form.register("assignedTo")}
              >
                <option value="">Unassigned</option>
                {options.counsellors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.role_name})
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="lead-stage">Pipeline Stage</Label>
              <Select id="lead-stage" {...form.register("stage")}>
                {LEAD_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="lead-value">Expected Value (INR ₹)</Label>
            <Input
              id="lead-value"
              type="text"
              inputMode="decimal"
              {...form.register("expectedValueInr")}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="lead-notes">Notes</Label>
          <Textarea
            id="lead-notes"
            placeholder="Counselling context, preferred batch timing, background..."
            {...form.register("notes")}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={form.formState.isSubmitting || Boolean(dupWarning?.exists)}
          >
            {form.formState.isSubmitting
              ? isEdit
                ? "Saving..."
                : "Creating..."
              : isEdit
                ? "Save Changes"
                : "Create Lead"}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
