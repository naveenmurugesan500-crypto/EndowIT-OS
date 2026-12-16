"use server";

import { revalidatePath } from "next/cache";
import { requireAnyPermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import {
  createCampaignSchema,
  updateCampaignSchema,
  type CreateCampaignInput,
  type UpdateCampaignInput,
} from "./schemas";

/** Create a marketing campaign (manual or attributed to Meta/Google/Website/Organic). */
export async function createCampaignAction(
  input: CreateCampaignInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["crm.campaigns.manage", "crm:campaigns_manage"]);
    const parsed = createCampaignSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("campaigns")
      .insert({
        name: parsed.name,
        platform: parsed.platform,
        channel: parsed.platform,
        external_campaign_id: parsed.externalCampaignId,
        adset_name: parsed.adsetName,
        external_adset_id: parsed.externalAdsetId,
        ad_name: parsed.adName,
        external_ad_id: parsed.externalAdId,
        utm_source: parsed.utmSource,
        utm_campaign: parsed.utmCampaign,
        budget_inr: parsed.budgetInr,
        spend_inr: parsed.spendInr,
        start_date: parsed.startDate,
        end_date: parsed.endDate,
        status: parsed.status,
        notes: parsed.notes,
        sync_source: "manual",
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to create campaign", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "create_campaign",
      entityType: "campaign",
      entityId: data.id,
      newData: {
        name: parsed.name,
        platform: parsed.platform,
        budget_inr: parsed.budgetInr,
        spend_inr: parsed.spendInr,
      },
    });

    revalidatePath("/crm/campaigns");
    revalidatePath("/crm");
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Update campaign details, spend, or status. */
export async function updateCampaignAction(
  input: UpdateCampaignInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["crm.campaigns.manage", "crm:campaigns_manage"]);
    const parsed = updateCampaignSchema.parse(input);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("campaigns")
      .select("id, name, budget_inr, spend_inr, status")
      .eq("id", parsed.campaignId)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Campaign not found", "NOT_FOUND", 404);
    }

    const { error } = await supabase
      .from("campaigns")
      .update({
        name: parsed.name,
        platform: parsed.platform,
        channel: parsed.platform,
        external_campaign_id: parsed.externalCampaignId,
        adset_name: parsed.adsetName,
        external_adset_id: parsed.externalAdsetId,
        ad_name: parsed.adName,
        external_ad_id: parsed.externalAdId,
        utm_source: parsed.utmSource,
        utm_campaign: parsed.utmCampaign,
        budget_inr: parsed.budgetInr,
        spend_inr: parsed.spendInr,
        start_date: parsed.startDate,
        end_date: parsed.endDate,
        status: parsed.status,
        notes: parsed.notes,
      })
      .eq("id", parsed.campaignId);

    if (error) {
      throw new AppError(error.message, "UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "update_campaign",
      entityType: "campaign",
      entityId: parsed.campaignId,
      oldData: {
        name: existing.name,
        budget_inr: existing.budget_inr,
        spend_inr: existing.spend_inr,
        status: existing.status,
      },
      newData: {
        name: parsed.name,
        budget_inr: parsed.budgetInr,
        spend_inr: parsed.spendInr,
        status: parsed.status,
      },
    });

    revalidatePath("/crm/campaigns");
    revalidatePath("/crm");
    return { ok: true, data: { id: parsed.campaignId } };
  } catch (error) {
    return toActionError(error);
  }
}
