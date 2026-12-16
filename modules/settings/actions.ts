"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import { prepareEmailProviderSecret } from "@/modules/notifications/email";

const organizationSettingsSchema = z.object({
  companyLegalName: z.string().trim().min(2).max(160),
  companyShortName: z.string().trim().min(2).max(100),
  companyGstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9A-Z]{15}$/, "GSTIN must be 15 alphanumeric characters")
    .optional()
    .or(z.literal("")),
  companyPan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "PAN must be valid 10-character format")
    .optional()
    .or(z.literal("")),
  companyAddress: z.string().trim().min(4).max(300),
  companyPhone: z.string().trim().max(30).optional().or(z.literal("")),
  companyEmail: z.string().trim().email("Valid company email required"),
  companyWebsite: z.string().trim().max(200).optional().or(z.literal("")),
  defaultInvoiceTerms: z.string().trim().min(4).max(500),
});

const emailProviderSchema = z.object({
  provider: z.enum(["disconnected", "resend", "webhook_relay"]),
  isActive: z.boolean(),
  fromName: z.string().trim().min(2).max(100),
  fromEmail: z.string().trim().email("Valid sender email required").optional().or(z.literal("")),
  replyToEmail: z.string().trim().email("Valid reply-to email required").optional().or(z.literal("")),
  apiEndpoint: z.string().trim().url("Valid HTTPS endpoint required").optional().or(z.literal("")),
  apiSecret: z.string().trim().max(300).optional().or(z.literal("")),
});

const saveRoleMatrixSchema = z.object({
  roleId: uuidSchema,
  permissionIds: z.array(uuidSchema),
});

/** Save Academy Legal Name, GSTIN, Address & Invoice Payment Terms in Settings -> General. */
export async function saveOrganizationSettingsAction(
  input: z.input<typeof organizationSettingsSchema>
): Promise<ActionResult<{ saved: boolean }>> {
  try {
    const actor = await requireAnyPermission(["settings.general.manage", "settings:manage_roles"]);
    const parsed = organizationSettingsSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase
      .from("organization_settings")
      .upsert(
        {
          singleton_key: "default",
          company_legal_name: parsed.companyLegalName,
          company_short_name: parsed.companyShortName,
          company_gstin: parsed.companyGstin || null,
          company_pan: parsed.companyPan || null,
          company_address: parsed.companyAddress,
          company_phone: parsed.companyPhone || null,
          company_email: parsed.companyEmail,
          company_website: parsed.companyWebsite || null,
          default_invoice_terms: parsed.defaultInvoiceTerms,
          updated_by: actor.id,
        },
        { onConflict: "singleton_key" }
      );

    if (error) {
      throw new AppError(error.message, "SETTINGS_SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "settings",
      action: "update_organization_settings",
      entityType: "organization_settings",
      newData: {
        company_legal_name: parsed.companyLegalName,
        company_gstin: parsed.companyGstin || null,
        company_email: parsed.companyEmail,
      },
    });

    revalidatePath("/settings/general");
    revalidatePath("/hr/payslips");
    revalidatePath("/finance/invoices");
    return { ok: true, data: { saved: true } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Save configurable server-side Email Provider credentials (masked in responses & audit logs). */
export async function saveEmailProviderSettingsAction(
  input: z.input<typeof emailProviderSchema>
): Promise<ActionResult<{ saved: boolean }>> {
  try {
    const actor = await requireAnyPermission([
      "settings.notifications.manage",
      "settings:manage_roles",
    ]);
    const parsed = emailProviderSchema.parse(input);
    const supabase = await createClient();

    const secretPatch = prepareEmailProviderSecret(parsed.apiSecret);
    const updatePayload: Record<string, unknown> = {
      singleton_key: "default",
      provider: parsed.provider,
      is_active: parsed.provider !== "disconnected" && parsed.isActive,
      from_name: parsed.fromName,
      from_email: parsed.fromEmail || null,
      reply_to_email: parsed.replyToEmail || null,
      api_endpoint: parsed.apiEndpoint || null,
      updated_by: actor.id,
    };

    if (secretPatch.secretEncrypted) {
      updatePayload.secret_encrypted = secretPatch.secretEncrypted;
      updatePayload.secret_masked = secretPatch.secretMasked;
    }

    const { error } = await supabase
      .from("email_provider_settings")
      .upsert(updatePayload, { onConflict: "singleton_key" });

    if (error) {
      throw new AppError(error.message, "EMAIL_SETTINGS_SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "settings",
      action: "update_email_provider",
      entityType: "email_provider_settings",
      newData: {
        provider: parsed.provider,
        is_active: updatePayload.is_active,
        from_email: parsed.fromEmail || null,
        credential_updated: Boolean(secretPatch.secretEncrypted),
      },
    });

    revalidatePath("/settings/notifications");
    return { ok: true, data: { saved: true } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Save full permission set for a role atomically with server-side anti-escalation guard & audit log. */
export async function saveRolePermissionMatrixAction(
  input: z.input<typeof saveRoleMatrixSchema>
): Promise<ActionResult<{ roleSlug: string; newCount: number }>> {
  try {
    const actor = await requirePermission("settings:manage_roles");
    const parsed = saveRoleMatrixSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("update_role_permissions_tx", {
      p_role_id: parsed.roleId,
      p_permission_ids: parsed.permissionIds,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to update role permissions", "RBAC_UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "settings",
      action: "update_role_permission_matrix",
      entityType: "role",
      entityId: parsed.roleId,
      newData: {
        role_slug: data.role_slug,
        previous_count: data.previous_count,
        new_count: data.new_count,
      },
    });

    revalidatePath("/settings/roles");
    revalidatePath("/settings/users");
    return {
      ok: true,
      data: {
        roleSlug: String(data.role_slug),
        newCount: Number(data.new_count ?? 0),
      },
    };
  } catch (error) {
    return toActionError(error);
  }
}
