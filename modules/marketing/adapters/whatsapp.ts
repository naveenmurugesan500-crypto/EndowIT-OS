import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import { sha256Hex } from "@/modules/marketing/crypto";
import { resolveServerDbClient } from "@/modules/marketing/db";

export interface WhatsappDispatchResult {
  status: "sent" | "failed" | "skipped_opt_out" | "duplicate" | "disconnected";
  messageId?: string;
  providerMessageId?: string | null;
  reason?: string;
}

/**
 * Official WhatsApp Business Cloud API template dispatcher.
 * Checks lead consent/opt-out, approved template existence, and idempotency key
 * before calling Graph API `/{version}/{phone_number_id}/messages`.
 */
export async function dispatchWhatsappTemplate(params: {
  leadId: string;
  templateName: string;
  variables?: string[];
  idempotencyKey?: string;
  createdBy?: string | null;
  db?: SupabaseClient;
}): Promise<WhatsappDispatchResult> {
  const admin = await resolveServerDbClient(params.db);

  const [{ data: lead }, { data: template }, { data: integration }] = await Promise.all([
    admin
      .from("leads")
      .select("id, full_name, phone, phone_normalized, whatsapp_opt_in, whatsapp_opt_out_at")
      .eq("id", params.leadId)
      .maybeSingle(),
    admin
      .from("whatsapp_templates")
      .select("id, template_name, language_code, status, is_active")
      .eq("template_name", params.templateName)
      .maybeSingle(),
    admin
      .from("marketing_integrations")
      .select("status, config, secrets_payload")
      .eq("provider", "whatsapp")
      .maybeSingle(),
  ]);

  if (!lead) {
    return { status: "failed", reason: "Lead not found" };
  }

  const normalizedPhone = lead.phone_normalized || normalizeIndianPhone(lead.phone);
  if (!normalizedPhone) {
    return { status: "failed", reason: "Lead has no valid normalized phone number" };
  }

  if (!template || !template.is_active || template.status !== "approved") {
    return {
      status: "failed",
      reason: `WhatsApp template "${params.templateName}" is not approved/active`,
    };
  }

  const idemKey =
    params.idempotencyKey?.trim() ||
    sha256Hex(`wa:${lead.id}:${template.template_name}:${new Date().toISOString().slice(0, 13)}`);

  // Prevent duplicate dispatches for the same idempotency key
  const { data: existing } = await admin
    .from("whatsapp_messages")
    .select("id, status, provider_message_id")
    .eq("idempotency_key", idemKey)
    .maybeSingle();

  if (existing) {
    return {
      status: "duplicate",
      messageId: existing.id as string,
      providerMessageId: (existing.provider_message_id as string | null) ?? null,
      reason: "Message already recorded for this idempotency key",
    };
  }

  // Enforce WhatsApp Business Policy opt-in & STOP opt-out
  if (!lead.whatsapp_opt_in || lead.whatsapp_opt_out_at) {
    const { data: skippedRow } = await admin
      .from("whatsapp_messages")
      .insert({
        lead_id: lead.id,
        recipient_phone_normalized: normalizedPhone,
        template_name: template.template_name,
        idempotency_key: idemKey,
        status: "skipped_opt_out",
        error_message: "Lead has opted out or lacks WhatsApp consent",
        created_by: params.createdBy ?? null,
      })
      .select("id")
      .single();

    return {
      status: "skipped_opt_out",
      messageId: skippedRow?.id as string | undefined,
      reason: "Lead opted out of WhatsApp communications",
    };
  }

  const config = (integration?.config as Record<string, unknown> | null) ?? {};
  const secrets = (integration?.secrets_payload as Record<string, unknown> | null) ?? {};
  const phoneNumberId =
    typeof config.phone_number_id === "string" ? config.phone_number_id.trim() : "";
  const version =
    typeof config.graph_api_version === "string" ? config.graph_api_version.trim() : "v21.0";
  const accessToken =
    typeof secrets.access_token === "string" ? secrets.access_token.trim() : "";

  if (!phoneNumberId || !accessToken || integration?.status === "disconnected") {
    const { data: failedRow } = await admin
      .from("whatsapp_messages")
      .insert({
        lead_id: lead.id,
        recipient_phone_normalized: normalizedPhone,
        template_name: template.template_name,
        idempotency_key: idemKey,
        status: "failed",
        error_message: "WhatsApp Cloud API credentials are not configured",
        created_by: params.createdBy ?? null,
      })
      .select("id")
      .single();

    return {
      status: "disconnected",
      messageId: failedRow?.id as string | undefined,
      reason: "WhatsApp Cloud API is disconnected (credentials unavailable)",
    };
  }

  const recipientDigits = normalizedPhone.replace(/^\+/, "");
  const bodyPayload = {
    messaging_product: "whatsapp",
    to: recipientDigits,
    type: "template",
    template: {
      name: template.template_name,
      language: { code: template.language_code || "en" },
      ...(params.variables && params.variables.length > 0
        ? {
            components: [
              {
                type: "body",
                parameters: params.variables.map((text) => ({ type: "text", text })),
              },
            ],
          }
        : {}),
    },
  };

  let providerMsgId: string | null = null;
  let sendStatus: "sent" | "failed" = "failed";
  let errMsg: string | null = null;

  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(bodyPayload),
        signal: AbortSignal.timeout(8000),
      }
    );
    const json = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (res.ok && json.messages?.[0]?.id) {
      providerMsgId = json.messages[0].id;
      sendStatus = "sent";
    } else {
      errMsg = json.error?.message || `Meta WhatsApp HTTP ${res.status}`;
    }
  } catch (err) {
    errMsg = err instanceof Error ? err.message : "WhatsApp API network error";
  }

  const { data: msgRow } = await admin
    .from("whatsapp_messages")
    .insert({
      lead_id: lead.id,
      recipient_phone_normalized: normalizedPhone,
      template_name: template.template_name,
      idempotency_key: idemKey,
      provider_message_id: providerMsgId,
      status: sendStatus,
      error_message: errMsg,
      sent_at: sendStatus === "sent" ? new Date().toISOString() : null,
      created_by: params.createdBy ?? null,
    })
    .select("id")
    .single();

  if (sendStatus === "sent") {
    await admin.from("lead_activities").insert({
      lead_id: lead.id,
      actor_id: params.createdBy ?? null,
      activity_type: "whatsapp",
      summary: `WhatsApp template "${template.template_name}" sent via Cloud API`,
      metadata: { provider_message_id: providerMsgId, template: template.template_name },
    });
  }

  return {
    status: sendStatus,
    messageId: msgRow?.id as string | undefined,
    providerMessageId: providerMsgId,
    reason: errMsg ?? undefined,
  };
}

/** Update delivery/read receipts or process STOP opt-out messages from Meta webhook. */
export async function processWhatsappWebhookEvents(
  payload: Record<string, unknown>,
  db?: SupabaseClient
) {
  const admin = await resolveServerDbClient(db);
  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  let updatedStatuses = 0;
  let optOutsProcessed = 0;

  for (const entry of entries) {
    const changes = Array.isArray((entry as Record<string, unknown>).changes)
      ? ((entry as Record<string, unknown>).changes as Array<Record<string, unknown>>)
      : [];
    for (const change of changes) {
      const value = (change.value as Record<string, unknown> | undefined) ?? {};
      const statuses = Array.isArray(value.statuses)
        ? (value.statuses as Array<Record<string, unknown>>)
        : [];
      for (const st of statuses) {
        const providerId = typeof st.id === "string" ? st.id : null;
        const statusStr = typeof st.status === "string" ? st.status : null;
        if (!providerId || !statusStr) continue;

        const nowIso = new Date().toISOString();
        const updateFields: Record<string, unknown> = {};
        if (statusStr === "sent") updateFields.status = "sent";
        if (statusStr === "delivered") {
          updateFields.status = "delivered";
          updateFields.delivered_at = nowIso;
        }
        if (statusStr === "read") {
          updateFields.status = "read";
          updateFields.read_at = nowIso;
        }
        if (statusStr === "failed") {
          updateFields.status = "failed";
          updateFields.error_message = "Delivery failed reported by WhatsApp webhook";
        }
        if (Object.keys(updateFields).length > 0) {
          const { count } = await admin
            .from("whatsapp_messages")
            .update(updateFields, { count: "exact" })
            .eq("provider_message_id", providerId);
          updatedStatuses += count ?? 0;
        }
      }

      // Handle inbound opt-out keywords (STOP / UNSUBSCRIBE / OPT OUT)
      const messages = Array.isArray(value.messages)
        ? (value.messages as Array<Record<string, unknown>>)
        : [];
      for (const msg of messages) {
        const from = typeof msg.from === "string" ? msg.from : null;
        const textObj = (msg.text as Record<string, unknown> | undefined) ?? {};
        const bodyText = typeof textObj.body === "string" ? textObj.body.trim().toUpperCase() : "";
        if (!from) continue;

        if (["STOP", "UNSUBSCRIBE", "OPTOUT", "OPT OUT"].includes(bodyText)) {
          const normalized = normalizeIndianPhone(from);
          if (normalized) {
            const { count } = await admin
              .from("leads")
              .update(
                {
                  whatsapp_opt_in: false,
                  whatsapp_opt_out_at: new Date().toISOString(),
                },
                { count: "exact" }
              )
              .eq("phone_normalized", normalized);
            optOutsProcessed += count ?? 0;
          }
        }
      }
    }
  }

  return { updatedStatuses, optOutsProcessed };
}
