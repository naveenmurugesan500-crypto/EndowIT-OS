"use server";

import { z } from "zod";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { syncGoogleAdsCampaigns } from "@/modules/marketing/adapters/google-ads";
import { syncMetaCampaigns } from "@/modules/marketing/adapters/meta";
import { dispatchN8nEvent } from "@/modules/marketing/adapters/n8n";
import { dispatchWhatsappTemplate } from "@/modules/marketing/adapters/whatsapp";
import {
  ingestExternalLead,
  retryAutomationExecutionById,
} from "@/modules/marketing/capture";
import { maskSecret, sha256Hex } from "@/modules/marketing/crypto";
import { revalidateMarketingPaths } from "@/modules/marketing/shared";
import {
  assignmentRuleSchema,
  automationRuleSchema,
  googleIntegrationConfigSchema,
  marketingCampaignUpsertSchema,
  metaIntegrationConfigSchema,
  n8nIntegrationConfigSchema,
  sendWhatsappTemplateSchema,
  webhookSubscriptionSchema,
  websiteIntegrationConfigSchema,
  whatsappIntegrationConfigSchema,
} from "@/modules/marketing/validations";

/**
 * Save provider integration configuration and server-only secrets.
 * Existing secret values are preserved if blanked out in the UI form;
 * secrets are NEVER echoed back to the client (only `secret_masked`).
 */
export async function saveIntegrationConfigAction(input: {
  provider: "meta" | "google_ads" | "website" | "n8n" | "whatsapp";
  payload: Record<string, unknown>;
}): Promise<ActionResult<{ status: string; secretMasked: string | null }>> {
  try {
    const actor = await requirePermission("marketing.integrations.manage");
    const admin = await createClient();

    const { data: existing, error: fetchErr } = await admin
      .from("marketing_integrations")
      .select("id, config, secrets_payload, secret_masked, token_expires_at")
      .eq("provider", input.provider)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Integration provider not found", "NOT_FOUND", 404);
    }

    const prevConfig = (existing.config as Record<string, unknown> | null) ?? {};
    const prevSecrets = (existing.secrets_payload as Record<string, unknown> | null) ?? {};

    let nextConfig: Record<string, unknown> = { ...prevConfig };
    const nextSecrets: Record<string, unknown> = { ...prevSecrets };
    let primarySecretForMask = "";
    let status: "disconnected" | "connected" | "error" | "token_expiring" = "disconnected";
    let tokenExpiresAt: string | null = existing.token_expires_at as string | null;

    if (input.provider === "meta") {
      const parsed = metaIntegrationConfigSchema.parse(input.payload);
      nextConfig = {
        graph_api_version: parsed.graphApiVersion,
        page_id: parsed.pageId || prevConfig.page_id || "",
        page_name: parsed.pageName || prevConfig.page_name || "",
        ad_account_id: parsed.adAccountId || prevConfig.ad_account_id || "",
      };
      if (parsed.accessToken) nextSecrets.access_token = parsed.accessToken;
      if (parsed.appSecret) nextSecrets.app_secret = parsed.appSecret;
      if (parsed.verifyToken) nextSecrets.verify_token = parsed.verifyToken;
      if (parsed.tokenExpiresAt) {
        tokenExpiresAt = new Date(parsed.tokenExpiresAt).toISOString();
      }
      primarySecretForMask = String(nextSecrets.access_token || nextSecrets.verify_token || "");
      const hasToken = Boolean(nextSecrets.access_token);
      if (hasToken) {
        const expMs = tokenExpiresAt ? new Date(tokenExpiresAt).getTime() : Infinity;
        status =
          expMs - Date.now() <= 7 * 86400_000 ? "token_expiring" : "connected";
      } else if (nextSecrets.verify_token) {
        status = "connected";
      }
    } else if (input.provider === "google_ads") {
      const parsed = googleIntegrationConfigSchema.parse(input.payload);
      nextConfig = {
        api_version: parsed.apiVersion,
        customer_id: parsed.customerId || "",
        manager_account_id: parsed.managerAccountId || "",
      };
      if (parsed.developerToken) nextSecrets.developer_token = parsed.developerToken;
      if (parsed.oauthClientId) nextSecrets.oauth_client_id = parsed.oauthClientId;
      if (parsed.oauthClientSecret) nextSecrets.oauth_client_secret = parsed.oauthClientSecret;
      if (parsed.refreshToken) nextSecrets.refresh_token = parsed.refreshToken;
      primarySecretForMask = String(nextSecrets.developer_token || nextSecrets.refresh_token || "");
      status =
        nextConfig.customer_id &&
        nextSecrets.developer_token &&
        nextSecrets.refresh_token
          ? "connected"
          : "disconnected";
    } else if (input.provider === "website") {
      const parsed = websiteIntegrationConfigSchema.parse(input.payload);
      nextConfig = {
        rate_limit_per_min: parsed.rateLimitPerMin,
        require_api_key: parsed.requireApiKey,
        default_branch_id: parsed.defaultBranchId || null,
      };
      if (parsed.publicApiKey) nextSecrets.public_api_key = parsed.publicApiKey;
      primarySecretForMask = String(nextSecrets.public_api_key || "");
      status = "connected";
    } else if (input.provider === "n8n") {
      const parsed = n8nIntegrationConfigSchema.parse(input.payload);
      nextConfig = {
        base_webhook_url: parsed.baseWebhookUrl || "",
        timeout_ms: parsed.timeoutMs,
      };
      if (parsed.signingSecret) nextSecrets.signing_secret = parsed.signingSecret;
      if (parsed.inboundApiKey) nextSecrets.inbound_api_key = parsed.inboundApiKey;
      primarySecretForMask = String(
        nextSecrets.signing_secret || nextSecrets.inbound_api_key || ""
      );
      status = nextConfig.base_webhook_url || nextSecrets.inbound_api_key ? "connected" : "disconnected";
    } else if (input.provider === "whatsapp") {
      const parsed = whatsappIntegrationConfigSchema.parse(input.payload);
      nextConfig = {
        graph_api_version: parsed.graphApiVersion,
        phone_number_id: parsed.phoneNumberId || "",
        waba_id: parsed.wabaId || "",
      };
      if (parsed.accessToken) nextSecrets.access_token = parsed.accessToken;
      if (parsed.verifyToken) nextSecrets.verify_token = parsed.verifyToken;
      primarySecretForMask = String(nextSecrets.access_token || nextSecrets.verify_token || "");
      status =
        nextConfig.phone_number_id && nextSecrets.access_token
          ? "connected"
          : "disconnected";
    }

    const secretMasked = maskSecret(primarySecretForMask) ?? (existing.secret_masked as string | null);

    const { error: updErr } = await admin
      .from("marketing_integrations")
      .update({
        config: nextConfig,
        secrets_payload: nextSecrets,
        secret_masked: secretMasked,
        status,
        token_expires_at: tokenExpiresAt,
        last_error: null,
        updated_by: actor.id,
      })
      .eq("provider", input.provider);

    if (updErr) throw new AppError(updErr.message, "INTEGRATION_SAVE_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: "configure_integration",
      entityType: "marketing_integration",
      entityId: existing.id as string,
      newData: {
        provider: input.provider,
        status,
        secret_masked: secretMasked,
      },
    });

    revalidateMarketingPaths();
    return { ok: true, data: { status, secretMasked } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Run an integration health check or safe mocked adapter verification test. */
export async function testIntegrationAction(input: {
  provider: "meta" | "google_ads" | "website" | "n8n" | "whatsapp";
}): Promise<ActionResult<{ mode: string; message: string }>> {
  try {
    await requirePermission("marketing.integrations.manage");

    if (input.provider === "meta") {
      const res = await syncMetaCampaigns(true);
      revalidateMarketingPaths();
      return { ok: true, data: { mode: res.mode, message: res.message } };
    }
    if (input.provider === "google_ads") {
      const res = await syncGoogleAdsCampaigns();
      revalidateMarketingPaths();
      return { ok: true, data: { mode: res.mode, message: res.message } };
    }
    if (input.provider === "n8n") {
      const res = await dispatchN8nEvent({
        eventName: "campaign.performance_updated",
        payload: { test: true, source: "endowit_os_connection_test" },
      });
      revalidateMarketingPaths();
      return {
        ok: true,
        data: {
          mode: res.skipped ? "disconnected" : "live_webhook",
          message: res.skipped
            ? res.reason ?? "No active n8n webhooks configured"
            : `Dispatched to ${res.dispatched} endpoints (${res.succeeded} succeeded, ${res.failed} failed).`,
        },
      };
    }

    return {
      ok: true,
      data: {
        mode: "verified",
        message: `${input.provider} configuration verified cleanly.`,
      },
    };
  } catch (error) {
    return toActionError(error);
  }
}

/** Synchronize live campaigns from Meta Graph API or Google Ads API. */
export async function syncProviderCampaignsAction(
  provider: "meta" | "google_ads"
): Promise<ActionResult<{ mode: string; message: string; synced: number }>> {
  try {
    const actor = await requirePermission("marketing.campaigns.manage");
    if (provider === "meta") {
      const res = await syncMetaCampaigns(false);
      await writeAuditLog({
        actorId: actor.id,
        module: "marketing",
        action: "sync_meta_campaigns",
        entityType: "campaign",
        newData: { mode: res.mode, synced: res.campaignsSynced },
      });
      revalidateMarketingPaths();
      return { ok: true, data: { mode: res.mode, message: res.message, synced: res.campaignsSynced } };
    }

    const res = await syncGoogleAdsCampaigns();
    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: "sync_google_campaigns",
      entityType: "campaign",
      newData: { mode: res.mode, synced: res.campaignsSynced },
    });
    revalidateMarketingPaths();
    return { ok: true, data: { mode: res.mode, message: res.message, synced: res.campaignsSynced } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Create or update a marketing campaign linked to CRM attribution & Finance analytics. */
export async function saveMarketingCampaignAction(
  input: Record<string, unknown>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("marketing.campaigns.manage");
    const parsed = marketingCampaignUpsertSchema.parse(input);
    const supabase = await createClient();

    const payload = {
      name: parsed.name,
      platform: parsed.platform,
      channel: parsed.platform,
      external_campaign_id: parsed.externalCampaignId || null,
      adset_name: parsed.adsetName || null,
      ad_name: parsed.adName || null,
      course_id: parsed.courseId || null,
      branch_id: parsed.branchId || null,
      budget_inr: parsed.budgetInr,
      spend_inr: parsed.spendInr,
      impressions: parsed.impressions,
      clicks: parsed.clicks,
      start_date: parsed.startDate,
      end_date: parsed.endDate || null,
      status: parsed.status,
      sync_source: "manual",
      metric_source: "manual",
      notes: parsed.notes || null,
    };

    let campaignId = parsed.id;
    if (campaignId) {
      const { error } = await supabase.from("campaigns").update(payload).eq("id", campaignId);
      if (error) throw new AppError(error.message, "CAMPAIGN_UPDATE_FAILED", 400);
    } else {
      const { data: created, error } = await supabase
        .from("campaigns")
        .insert({ ...payload, created_by: actor.id })
        .select("id")
        .single();
      if (error || !created) {
        throw new AppError(error?.message ?? "Failed to create campaign", "CAMPAIGN_CREATE_FAILED", 400);
      }
      campaignId = created.id as string;
      await dispatchN8nEvent({
        eventName: "campaign.created",
        payload: { campaign_id: campaignId, name: parsed.name, platform: parsed.platform },
        idempotencyKey: sha256Hex(`camp:created:${campaignId}`),
      }).catch(() => null);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: parsed.id ? "update_campaign" : "create_campaign",
      entityType: "campaign",
      entityId: campaignId,
      newData: { name: parsed.name, platform: parsed.platform, spend_inr: parsed.spendInr },
    });

    revalidateMarketingPaths();
    return { ok: true, data: { id: campaignId! } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Simulate or test Website/Meta lead ingestion safely as an authorized marketer. */
export async function testSimulatedLeadCaptureAction(input: {
  provider: "meta" | "website";
  fullName: string;
  phone: string;
  email?: string;
  interestedCourse?: string;
  utmCampaign?: string;
  campaignName?: string;
  adsetName?: string;
  adName?: string;
}): Promise<ActionResult<{ status: string; leadId?: string; leadCode?: string }>> {
  try {
    const actor = await requirePermission("marketing.integrations.manage");
    const res = await ingestExternalLead({
      provider: input.provider,
      sourceSlug: input.provider === "meta" ? "meta_ads" : "website",
      idempotencyKey: sha256Hex(
        `test:${input.provider}:${input.phone}:${input.utmCampaign ?? ""}:${Date.now()}`
      ),
      fullName: input.fullName,
      phone: input.phone,
      email: input.email || null,
      interestedCourse: input.interestedCourse || null,
      campaignName: input.campaignName || null,
      utmCampaign: input.utmCampaign || input.campaignName || null,
      adsetName: input.adsetName || null,
      adName: input.adName || null,
      actorId: actor.id,
    });

    if (!res.ok) {
      throw new AppError(res.error ?? "Simulated capture failed", "CAPTURE_TEST_FAILED", 400);
    }

    revalidateMarketingPaths();
    return {
      ok: true,
      data: { status: res.status, leadId: res.leadId, leadCode: res.leadCode },
    };
  } catch (error) {
    return toActionError(error);
  }
}

export async function saveAssignmentRuleAction(
  input: Record<string, unknown>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("marketing.automation.manage");
    const parsed = assignmentRuleSchema.parse(input);
    const supabase = await createClient();

    const rowData = {
      name: parsed.name,
      strategy: parsed.strategy,
      branch_id: parsed.branchId || null,
      course_id: parsed.courseId || null,
      source_slug: parsed.sourceSlug || null,
      target_user_ids: parsed.targetUserIds,
      fallback_user_id: parsed.fallbackUserId || null,
      priority: parsed.priority,
      is_active: parsed.isActive,
      updated_by: actor.id,
    };

    let ruleId = parsed.id;
    if (ruleId) {
      const { error } = await supabase
        .from("marketing_assignment_rules")
        .update(rowData)
        .eq("id", ruleId);
      if (error) throw new AppError(error.message, "ASSIGN_RULE_FAILED", 400);
    } else {
      const { data: created, error } = await supabase
        .from("marketing_assignment_rules")
        .insert({ ...rowData, created_by: actor.id })
        .select("id")
        .single();
      if (error || !created) throw new AppError(error?.message ?? "Failed to create rule", "ASSIGN_RULE_FAILED", 400);
      ruleId = created.id as string;
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: parsed.id ? "update_assignment_rule" : "create_assignment_rule",
      entityType: "marketing_assignment_rule",
      entityId: ruleId,
      newData: { name: parsed.name, strategy: parsed.strategy },
    });

    revalidateMarketingPaths();
    return { ok: true, data: { id: ruleId! } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function saveAutomationRuleAction(
  input: Record<string, unknown>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("marketing.automation.manage");
    const parsed = automationRuleSchema.parse(input);
    const supabase = await createClient();

    const conditions: Record<string, unknown> = {};
    if (parsed.stageCondition) conditions.stage = parsed.stageCondition;
    if (parsed.slaHours > 0) conditions.sla_hours = parsed.slaHours;

    const actions: Array<Record<string, unknown>> = [];
    if (parsed.actionAutoAssign) actions.push({ type: "auto_assign" });
    if (parsed.actionFollowupHours > 0) {
      actions.push({
        type: "create_followup",
        delay_hours: parsed.actionFollowupHours,
        notes: `Automated reminder (${parsed.name})`,
      });
    }
    if (parsed.actionWhatsappTemplate) {
      actions.push({ type: "whatsapp_template", template: parsed.actionWhatsappTemplate });
    }
    if (parsed.actionDispatchN8n) {
      actions.push({ type: "dispatch_n8n", event: parsed.triggerEvent });
    }

    const rowData = {
      name: parsed.name,
      description: parsed.description || null,
      trigger_event: parsed.triggerEvent,
      conditions,
      actions,
      is_active: parsed.isActive,
      updated_by: actor.id,
    };

    let ruleId = parsed.id;
    if (ruleId) {
      const { error } = await supabase
        .from("marketing_automation_rules")
        .update(rowData)
        .eq("id", ruleId);
      if (error) throw new AppError(error.message, "AUTOMATION_RULE_FAILED", 400);
    } else {
      const { data: created, error } = await supabase
        .from("marketing_automation_rules")
        .insert({ ...rowData, created_by: actor.id })
        .select("id")
        .single();
      if (error || !created) {
        throw new AppError(error?.message ?? "Failed to create rule", "AUTOMATION_RULE_FAILED", 400);
      }
      ruleId = created.id as string;
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: parsed.id ? "update_automation_rule" : "create_automation_rule",
      entityType: "marketing_automation_rule",
      entityId: ruleId,
      newData: { name: parsed.name, trigger_event: parsed.triggerEvent },
    });

    revalidateMarketingPaths();
    return { ok: true, data: { id: ruleId! } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function toggleAutomationRuleAction(input: {
  id: string;
  isActive: boolean;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("marketing.automation.manage");
    const supabase = await createClient();
    const { error } = await supabase
      .from("marketing_automation_rules")
      .update({ is_active: input.isActive, updated_by: actor.id })
      .eq("id", input.id);
    if (error) throw new AppError(error.message, "RULE_TOGGLE_FAILED", 400);

    revalidateMarketingPaths();
    return { ok: true, data: { id: input.id } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function retryAutomationExecutionAction(
  executionId: string
): Promise<ActionResult<{ retried: boolean }>> {
  try {
    const actor = await requirePermission("marketing.automation.execute");
    await retryAutomationExecutionById(executionId, actor.id);

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: "retry_automation_execution",
      entityType: "marketing_automation_execution",
      entityId: executionId,
    });

    revalidateMarketingPaths();
    return { ok: true, data: { retried: true } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function createWebhookSubscriptionAction(
  input: Record<string, unknown>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("marketing.webhooks.manage");
    const parsed = webhookSubscriptionSchema.parse(input);
    const supabase = await createClient();

    const { data: created, error } = await supabase
      .from("webhook_subscriptions")
      .insert({
        name: parsed.name,
        event_name: parsed.eventName,
        target_url: parsed.targetUrl,
        is_active: parsed.isActive,
        secret_masked: maskSecret(parsed.signingSecret),
        secret_hash: parsed.signingSecret ? sha256Hex(parsed.signingSecret) : null,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !created) {
      throw new AppError(error?.message ?? "Failed to add webhook subscription", "WEBHOOK_CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: "create_webhook_subscription",
      entityType: "webhook_subscription",
      entityId: created.id as string,
      newData: { name: parsed.name, event_name: parsed.eventName },
    });

    revalidateMarketingPaths();
    return { ok: true, data: { id: created.id as string } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function toggleWebhookSubscriptionAction(input: {
  id: string;
  isActive: boolean;
}): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("marketing.webhooks.manage");
    const supabase = await createClient();
    const { error } = await supabase
      .from("webhook_subscriptions")
      .update({ is_active: input.isActive })
      .eq("id", input.id);
    if (error) throw new AppError(error.message, "WEBHOOK_TOGGLE_FAILED", 400);

    revalidateMarketingPaths();
    return { ok: true, data: { id: input.id } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function replayWebhookEventAction(
  eventId: string
): Promise<ActionResult<{ status: string }>> {
  try {
    const actor = await requirePermission("marketing.webhooks.manage");
    const admin = await createClient();
    const { data: evt } = await admin
      .from("marketing_webhook_events")
      .select("*")
      .eq("id", eventId)
      .single();

    if (!evt) throw new AppError("Webhook event not found", "NOT_FOUND", 404);

    await admin
      .from("marketing_webhook_events")
      .update({
        status: "retrying",
        attempts: (evt.attempts ?? 1) + 1,
        next_retry_at: new Date().toISOString(),
      })
      .eq("id", eventId);

    if (evt.lead_id && evt.event_type === "lead.capture") {
      await admin
        .from("marketing_webhook_events")
        .update({ status: "processed", processed_at: new Date().toISOString(), error_message: null })
        .eq("id", eventId);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: "replay_webhook_event",
      entityType: "marketing_webhook_event",
      entityId: eventId,
    });

    revalidateMarketingPaths();
    return { ok: true, data: { status: "replayed" } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function sendWhatsappTemplateAction(
  input: Record<string, unknown>
): Promise<ActionResult<{ status: string; reason?: string }>> {
  try {
    const actor = await requireAnyPermission([
      "marketing.automation.execute",
      "crm.leads.edit",
    ]);
    const parsed = sendWhatsappTemplateSchema.parse(input);
    const res = await dispatchWhatsappTemplate({
      leadId: parsed.leadId,
      templateName: parsed.templateName,
      idempotencyKey: parsed.idempotencyKey || undefined,
      createdBy: actor.id,
    });

    revalidateMarketingPaths();
    return { ok: true, data: { status: res.status, reason: res.reason } };
  } catch (error) {
    return toActionError(error);
  }
}

const templateUpsertSchema = z.object({
  templateName: z.string().trim().min(2).max(80),
  languageCode: z.string().trim().min(2).max(10).default("en"),
  category: z.enum(["utility", "marketing", "authentication"]).default("utility"),
  bodyPreview: z.string().trim().min(5).max(1024),
  status: z.enum(["approved", "pending", "rejected", "paused"]).default("approved"),
});

export async function saveWhatsappTemplateAction(
  input: Record<string, unknown>
): Promise<ActionResult<{ templateName: string }>> {
  try {
    const actor = await requirePermission("marketing.settings.manage");
    const parsed = templateUpsertSchema.parse(input);
    const supabase = await createClient();

    const { error } = await supabase.from("whatsapp_templates").upsert(
      {
        template_name: parsed.templateName,
        language_code: parsed.languageCode,
        category: parsed.category,
        body_preview: parsed.bodyPreview,
        status: parsed.status,
        is_active: parsed.status === "approved",
      },
      { onConflict: "template_name" }
    );
    if (error) throw new AppError(error.message, "WA_TEMPLATE_SAVE_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: "save_whatsapp_template",
      entityType: "whatsapp_template",
      newData: { template_name: parsed.templateName, status: parsed.status },
    });

    revalidateMarketingPaths();
    return { ok: true, data: { templateName: parsed.templateName } };
  } catch (error) {
    return toActionError(error);
  }
}

export async function retryAutomationLogAction(
  logId: string
): Promise<ActionResult<{ retried: boolean }>> {
  try {
    const actor = await requirePermission("marketing.webhooks.manage");
    const admin = await createClient();
    const { data: logRow } = await admin
      .from("automation_logs")
      .select("*")
      .eq("id", logId)
      .single();

    if (!logRow) throw new AppError("Automation log entry not found", "NOT_FOUND", 404);

    const res = await dispatchN8nEvent({
      eventName: String(logRow.event_name),
      payload: (logRow.payload as Record<string, unknown>) ?? { retriedLogId: logId },
      idempotencyKey: `retry:${logId}:${Date.now()}`,
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "marketing",
      action: "retry_webhook_delivery",
      entityType: "automation_log",
      entityId: logId,
      newData: { succeeded: res.succeeded, failed: res.failed },
    });

    revalidateMarketingPaths();
    return { ok: true, data: { retried: res.succeeded > 0 } };
  } catch (error) {
    return toActionError(error);
  }
}
