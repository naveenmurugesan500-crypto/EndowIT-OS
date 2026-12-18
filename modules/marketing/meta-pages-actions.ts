"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { encryptSensitiveValue } from "@/lib/security/pii-crypto";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { testMetaPageConnection } from "@/modules/marketing/adapters/meta";

const upsertMetaPageSchema = z.object({
  id: z.string().uuid().optional(),
  pageId: z
    .string()
    .trim()
    .min(5, "Facebook Page ID is required")
    .max(64)
    .regex(/^[0-9]+$/, "Facebook Page ID must be numeric"),
  pageName: z.string().trim().min(2, "Page Display Name is required").max(120),
  pageAccessToken: z.string().trim().max(2048).optional(),
  tokenExpiresAt: z.string().trim().optional(),
  adAccountIdsRaw: z.string().trim().max(1000).optional(),
  isActive: z.boolean().default(true),
  webhookSubscriptionStatus: z.enum(["subscribed", "unsubscribed", "error"]).default("unsubscribed"),
});

function parseAdAccountIds(raw?: string): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

export async function upsertMetaPageAction(
  input: z.infer<typeof upsertMetaPageSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "settings.integrations.manage",
      "marketing.integrations.manage",
      "settings:manage_roles",
    ]);
    const parsed = upsertMetaPageSchema.parse(input);
    const supabase = await createClient();
    const adAccountIds = parseAdAccountIds(parsed.adAccountIdsRaw);

    const payload: Record<string, unknown> = {
      page_id: parsed.pageId,
      page_name: parsed.pageName,
      ad_account_ids: adAccountIds,
      is_active: parsed.isActive,
      webhook_subscription_status: parsed.webhookSubscriptionStatus,
      token_expires_at: parsed.tokenExpiresAt ? new Date(parsed.tokenExpiresAt).toISOString() : null,
      updated_by: actor.id,
    };

    if (parsed.pageAccessToken && parsed.pageAccessToken.length > 0) {
      payload.page_access_token_encrypted = encryptSensitiveValue(parsed.pageAccessToken);
      payload.token_last4 = parsed.pageAccessToken.slice(-4);
      payload.connection_status = parsed.isActive ? "connected" : "disconnected";
      payload.last_error = null;
    }

    let savedId = parsed.id;
    if (parsed.id) {
      const { error } = await supabase.from("meta_pages").update(payload).eq("id", parsed.id);
      if (error) throw new AppError(error.message, "META_PAGE_UPDATE_FAILED", 400);
    } else {
      payload.created_by = actor.id;
      if (!parsed.pageAccessToken) {
        payload.connection_status = "disconnected";
      }
      const { data, error } = await supabase
        .from("meta_pages")
        .insert(payload)
        .select("id")
        .single();
      if (error || !data) {
        throw new AppError(error?.message ?? "Failed to create Meta Page", "META_PAGE_CREATE_FAILED", 400);
      }
      savedId = data.id;
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: parsed.id ? "meta_page_updated" : "meta_page_created",
      entityType: "meta_pages",
      entityId: savedId,
      newData: {
        page_id: parsed.pageId,
        page_name: parsed.pageName,
        ad_account_ids: adAccountIds,
        is_active: parsed.isActive,
        token_updated: Boolean(parsed.pageAccessToken),
      },
    });

    revalidatePath("/settings/integrations/meta");
    revalidatePath("/marketing/integrations/meta");
    return { ok: true, data: { id: savedId! } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function toggleMetaPageActiveAction(
  id: string,
  isActive: boolean
): Promise<ActionResult<{ updated: boolean }>> {
  try {
    const actor = await requireAnyPermission([
      "settings.integrations.manage",
      "marketing.integrations.manage",
      "settings:manage_roles",
    ]);
    if (!z.string().uuid().safeParse(id).success) {
      throw new AppError("Invalid Page ID", "INVALID_ID", 400);
    }
    const supabase = await createClient();
    const { error } = await supabase
      .from("meta_pages")
      .update({
        is_active: isActive,
        connection_status: isActive ? "connected" : "disconnected",
        updated_by: actor.id,
      })
      .eq("id", id);
    if (error) throw new AppError(error.message, "META_PAGE_TOGGLE_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: isActive ? "meta_page_enabled" : "meta_page_disabled",
      entityType: "meta_pages",
      entityId: id,
    });

    revalidatePath("/settings/integrations/meta");
    revalidatePath("/marketing/integrations/meta");
    return { ok: true, data: { updated: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function deleteMetaPageAction(id: string): Promise<ActionResult<{ deleted: boolean }>> {
  try {
    const actor = await requireAnyPermission([
      "settings.integrations.manage",
      "marketing.integrations.manage",
      "settings:manage_roles",
    ]);
    if (!z.string().uuid().safeParse(id).success) {
      throw new AppError("Invalid Page ID", "INVALID_ID", 400);
    }
    const supabase = await createClient();
    const { error } = await supabase.from("meta_pages").delete().eq("id", id);
    if (error) throw new AppError(error.message, "META_PAGE_DELETE_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: "meta_page_deleted",
      entityType: "meta_pages",
      entityId: id,
    });

    revalidatePath("/settings/integrations/meta");
    revalidatePath("/marketing/integrations/meta");
    return { ok: true, data: { deleted: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function testMetaPageConnectionAction(id: string): Promise<
  ActionResult<{
    ok: boolean;
    status: "connected" | "disconnected" | "error" | "token_expired";
    message: string;
  }>
> {
  try {
    await requireAnyPermission([
      "settings.integrations.manage",
      "marketing.integrations.manage",
      "settings:manage_roles",
    ]);
    if (!z.string().uuid().safeParse(id).success) {
      throw new AppError("Invalid Page ID", "INVALID_ID", 400);
    }
    const res = await testMetaPageConnection(id);
    revalidatePath("/settings/integrations/meta");
    revalidatePath("/marketing/integrations/meta");
    return { ok: true, data: res };
  } catch (error) {
    return toActionError(error);
  }
}
