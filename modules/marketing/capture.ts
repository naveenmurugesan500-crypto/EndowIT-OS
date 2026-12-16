import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import { dispatchN8nEvent } from "@/modules/marketing/adapters/n8n";
import { dispatchWhatsappTemplate } from "@/modules/marketing/adapters/whatsapp";
import { sanitizeWebhookPayload, sha256Hex } from "@/modules/marketing/crypto";
import { resolveServerDbClient } from "@/modules/marketing/db";

export interface IngestExternalLeadParams {
  provider: "meta" | "google_ads" | "website" | "n8n" | "whatsapp";
  sourceSlug:
    | "meta_ads"
    | "google_ads"
    | "website"
    | "organic"
    | "manual"
    | "referral"
    | "whatsapp"
    | "other";
  idempotencyKey: string;
  externalEventId?: string | null;
  fullName: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  interestedCourse?: string | null;
  interestedCourseId?: string | null;
  branchId?: string | null;
  campaignId?: string | null;
  externalCampaignId?: string | null;
  campaignName?: string | null;
  adsetName?: string | null;
  adName?: string | null;
  formId?: string | null;
  landingPage?: string | null;
  referrer?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  utmTerm?: string | null;
  whatsappOptIn?: boolean;
  actorId?: string | null;
  notes?: string | null;
  rawPayload?: Record<string, unknown>;
  db?: SupabaseClient;
}

export interface IngestLeadResult {
  ok: boolean;
  status: "created" | "duplicate" | "failed";
  leadId?: string;
  leadCode?: string;
  assignedTo?: string | null;
  webhookEventId?: string;
  error?: string;
}

const VALID_LEAD_SOURCE_SLUGS = new Set([
  "meta_ads",
  "google_ads",
  "website",
  "organic",
  "manual",
  "referral",
  "whatsapp",
  "other",
]);

/**
 * Unified Lead Capture Engine.
 * Flow: Idempotency Check -> Normalize Phone -> Resolve Source/Course/Campaign ->
 * Duplicate Check (Preserve Initial Attribution) -> Create or Enrich Lead ->
 * Evaluate Automation Rules (Auto-Assign, WhatsApp, n8n).
 */
export async function ingestExternalLead(
  params: IngestExternalLeadParams
): Promise<IngestLeadResult> {
  const admin = await resolveServerDbClient(params.db);
  const payloadHash = sha256Hex(JSON.stringify(params.rawPayload ?? params));
  const sanitized = sanitizeWebhookPayload(
    params.rawPayload ?? {
      provider: params.provider,
      sourceSlug: params.sourceSlug,
      fullName: params.fullName,
      phone: params.phone,
      email: params.email ?? "",
      utmCampaign: params.utmCampaign ?? "",
    }
  );

  // 1. Webhook / capture idempotency check
  const { data: existingEvt } = await admin
    .from("marketing_webhook_events")
    .select("id, status, lead_id")
    .eq("idempotency_key", params.idempotencyKey)
    .maybeSingle();

  if (existingEvt && (existingEvt.status === "processed" || existingEvt.status === "duplicate")) {
    return {
      ok: true,
      status: "duplicate",
      leadId: (existingEvt.lead_id as string | null) ?? undefined,
      webhookEventId: existingEvt.id as string,
    };
  }

  let webhookEventId = existingEvt?.id as string | undefined;
  if (!webhookEventId) {
    const { data: evtRow, error: evtErr } = await admin
      .from("marketing_webhook_events")
      .insert({
        provider: params.provider,
        event_type: "lead.capture",
        idempotency_key: params.idempotencyKey,
        external_event_id: params.externalEventId ?? null,
        status: "received",
        sanitized_payload: sanitized,
        payload_hash: payloadHash,
      })
      .select("id")
      .single();

    if (evtErr) {
      return { ok: false, status: "failed", error: evtErr.message };
    }
    webhookEventId = evtRow.id as string;
  }

  // 2. Validate and normalize Indian phone number
  const normalizedPhone = normalizeIndianPhone(params.phone);
  if (!normalizedPhone) {
    await admin
      .from("marketing_webhook_events")
      .update({
        status: "failed",
        error_message: `Invalid phone number format: "${params.phone}"`,
      })
      .eq("id", webhookEventId);
    return {
      ok: false,
      status: "failed",
      webhookEventId,
      error: "Invalid Indian or international mobile phone number",
    };
  }

  try {
    const normalizedSource = VALID_LEAD_SOURCE_SLUGS.has(params.sourceSlug)
      ? params.sourceSlug
      : "other";

    // 3. Resolve Source, Course, Campaign & Default Branch
    const [sourceRes, websiteCfgRes] = await Promise.all([
      admin.from("lead_sources").select("id").eq("slug", normalizedSource).maybeSingle(),
      admin
        .from("marketing_integrations")
        .select("config")
        .eq("provider", "website")
        .maybeSingle(),
    ]);
    const sourceId = (sourceRes.data?.id as string | undefined) ?? null;

    let resolvedCourseId = params.interestedCourseId ?? null;
    let resolvedCourseName = params.interestedCourse ?? null;
    if (!resolvedCourseId && params.interestedCourse?.trim()) {
      const term = params.interestedCourse.trim();
      const { data: courseMatch } = await admin
        .from("courses")
        .select("id, title")
        .eq("is_active", true)
        .or(`title.ilike.%${term}%,code.ilike.${term}`)
        .limit(1)
        .maybeSingle();
      if (courseMatch) {
        resolvedCourseId = courseMatch.id as string;
        resolvedCourseName = courseMatch.title as string;
      }
    }

    let resolvedCampaignId = params.campaignId ?? null;
    if (!resolvedCampaignId && params.externalCampaignId?.trim()) {
      const { data: campByExt } = await admin
        .from("campaigns")
        .select("id")
        .eq("external_campaign_id", params.externalCampaignId.trim())
        .maybeSingle();
      if (campByExt) resolvedCampaignId = campByExt.id as string;
    }
    const campTerm = params.utmCampaign?.trim() || params.campaignName?.trim();
    if (!resolvedCampaignId && campTerm) {
      const { data: campByName } = await admin
        .from("campaigns")
        .select("id")
        .or(`name.ilike.${campTerm},utm_campaign.ilike.${campTerm}`)
        .limit(1)
        .maybeSingle();
      if (campByName) resolvedCampaignId = campByName.id as string;
    }

    const defaultBranch = (websiteCfgRes.data?.config as { default_branch_id?: string } | null)
      ?.default_branch_id;
    let resolvedBranchId = params.branchId ?? defaultBranch ?? null;
    if (!resolvedBranchId) {
      const { data: firstBranch } = await admin
        .from("branches")
        .select("id")
        .eq("is_active", true)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      resolvedBranchId = (firstBranch?.id as string | undefined) ?? null;
    }

    // 4. Check existing active lead by phone_normalized (Single Master CRM Rule)
    const { data: existingLead } = await admin
      .from("leads")
      .select("id, lead_code, email, city, interested_course_id, assigned_to")
      .eq("phone_normalized", normalizedPhone)
      .eq("is_archived", false)
      .maybeSingle();

    if (existingLead) {
      // Preserve initial_source_id, initial_campaign_id & assigned_to strictly
      const patchFields: Record<string, unknown> = {};
      if (!existingLead.email && params.email?.trim()) patchFields.email = params.email.trim();
      if (!existingLead.city && params.city?.trim()) patchFields.city = params.city.trim();
      if (!existingLead.interested_course_id && resolvedCourseId) {
        patchFields.interested_course_id = resolvedCourseId;
      }
      if (Object.keys(patchFields).length > 0) {
        await admin.from("leads").update(patchFields).eq("id", existingLead.id);
      }

      await admin.from("lead_activities").insert({
        lead_id: existingLead.id,
        actor_id: params.actorId ?? null,
        activity_type: "note",
        summary: `Duplicate enquiry captured via ${normalizedSource}; original campaign attribution preserved.`,
        metadata: {
          provider: params.provider,
          utm_source: params.utmSource ?? null,
          utm_campaign: params.utmCampaign ?? null,
        },
      });

      await admin
        .from("marketing_webhook_events")
        .update({
          status: "duplicate",
          lead_id: existingLead.id,
          processed_at: new Date().toISOString(),
        })
        .eq("id", webhookEventId);

      return {
        ok: true,
        status: "duplicate",
        leadId: existingLead.id as string,
        leadCode: existingLead.lead_code as string,
        assignedTo: (existingLead.assigned_to as string | null) ?? null,
        webhookEventId,
      };
    }

    // 5. Insert new CRM lead preserving initial source & campaign attribution
    const { data: created, error: insertErr } = await admin
      .from("leads")
      .insert({
        full_name: params.fullName.trim(),
        phone: params.phone.trim(),
        phone_normalized: normalizedPhone,
        email: params.email?.trim() || null,
        city: params.city?.trim() || null,
        source: normalizedSource,
        source_id: sourceId,
        initial_source_id: sourceId,
        campaign_id: resolvedCampaignId,
        initial_campaign_id: resolvedCampaignId,
        adset_name: params.adsetName?.trim() || null,
        ad_name: params.adName?.trim() || null,
        external_lead_id: params.externalEventId?.trim() || null,
        interested_course_id: resolvedCourseId,
        branch_id: resolvedBranchId,
        stage: "new_lead",
        priority: "medium",
        landing_page: params.landingPage?.trim() || null,
        referrer: params.referrer?.trim() || null,
        utm_source: params.utmSource?.trim() || null,
        utm_medium: params.utmMedium?.trim() || null,
        utm_campaign: params.utmCampaign?.trim() || null,
        utm_content: params.utmContent?.trim() || null,
        utm_term: params.utmTerm?.trim() || null,
        meta_form_id: params.formId?.trim() || null,
        whatsapp_opt_in: params.whatsappOptIn ?? true,
        notes: params.notes?.trim() || null,
        created_by: params.actorId ?? null,
      })
      .select("id, lead_code, assigned_to")
      .single();

    if (insertErr || !created) {
      await admin
        .from("marketing_webhook_events")
        .update({
          status: "failed",
          error_message: insertErr?.message ?? "Failed to create CRM lead",
        })
        .eq("id", webhookEventId);
      return {
        ok: false,
        status: "failed",
        webhookEventId,
        error: insertErr?.message ?? "Failed to create CRM lead",
      };
    }

    await Promise.all([
      admin.from("lead_stage_history").insert({
        lead_id: created.id,
        from_stage: null,
        to_stage: "new_lead",
        changed_by: params.actorId ?? null,
        reason: `Captured via ${params.provider}`,
      }),
      admin.from("lead_activities").insert({
        lead_id: created.id,
        actor_id: params.actorId ?? null,
        activity_type: "created",
        summary: `Lead ${created.lead_code} captured via ${params.provider} (${normalizedSource})`,
        metadata: {
          provider: params.provider,
          course: resolvedCourseName ?? null,
          utm_campaign: params.utmCampaign ?? null,
        },
      }),
      admin
        .from("marketing_webhook_events")
        .update({
          status: "processed",
          lead_id: created.id,
          processed_at: new Date().toISOString(),
        })
        .eq("id", webhookEventId),
    ]);

    // 6. Trigger automation rules for lead.created (Auto-assign, WhatsApp, n8n)
    await evaluateAutomationRulesForLead({
      triggerEvent: "lead.created",
      leadId: created.id as string,
      idempotencyBase: params.idempotencyKey,
      actorId: params.actorId ?? null,
      db: admin,
    });

    const { data: refreshedLead } = await admin
      .from("leads")
      .select("assigned_to")
      .eq("id", created.id)
      .maybeSingle();

    return {
      ok: true,
      status: "created",
      leadId: created.id as string,
      leadCode: created.lead_code as string,
      assignedTo: (refreshedLead?.assigned_to as string | null) ?? null,
      webhookEventId,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Lead ingestion failed";
    await admin
      .from("marketing_webhook_events")
      .update({ status: "failed", error_message: errMsg })
      .eq("id", webhookEventId);
    return { ok: false, status: "failed", webhookEventId, error: errMsg };
  }
}

/**
 * Evaluate active `marketing_automation_rules` matching a trigger event and lead.
 * Safely records every execution inside `marketing_automation_executions`.
 */
export async function evaluateAutomationRulesForLead(params: {
  triggerEvent:
    | "lead.created"
    | "lead.assigned"
    | "lead.not_contacted"
    | "lead.stage_changed"
    | "lead.followup_due"
    | "lead.followup_overdue"
    | "student.converted";
  leadId: string;
  stageValue?: string;
  idempotencyBase?: string;
  actorId?: string | null;
  db?: SupabaseClient;
}) {
  const admin = await resolveServerDbClient(params.db);

  const [{ data: rules }, { data: lead }] = await Promise.all([
    admin
      .from("marketing_automation_rules")
      .select("*")
      .eq("trigger_event", params.triggerEvent)
      .eq("is_active", true),
    admin
      .from("leads")
      .select("id, lead_code, full_name, stage, assigned_to, branch_id, interested_course_id")
      .eq("id", params.leadId)
      .maybeSingle(),
  ]);

  if (!lead || !rules || rules.length === 0) return [];

  const results: Array<{ ruleId: string; status: string; summary: string }> = [];

  for (const rule of rules) {
    const conds = (rule.conditions as Record<string, unknown> | null) ?? {};
    if (
      typeof conds.stage === "string" &&
      conds.stage.trim() &&
      conds.stage.trim() !== (params.stageValue ?? lead.stage)
    ) {
      continue;
    }

    const execIdemKey = sha256Hex(
      `rule:${rule.id}:lead:${lead.id}:${params.triggerEvent}:${params.idempotencyBase ?? lead.stage}`
    );

    const { data: prior } = await admin
      .from("marketing_automation_executions")
      .select("id, status")
      .eq("idempotency_key", execIdemKey)
      .maybeSingle();

    if (prior?.status === "succeeded") {
      continue;
    }

    const actions = Array.isArray(rule.actions)
      ? (rule.actions as Array<Record<string, unknown>>)
      : [];

    const summaryParts: string[] = [];
    let execStatus: "succeeded" | "failed" | "skipped" = "succeeded";
    let errMsg: string | null = null;

    try {
      for (const action of actions) {
        const type = String(action.type ?? "");
        if (type === "auto_assign") {
          const { data: assignData, error: assignErr } = await admin.rpc("auto_assign_lead_tx", {
            p_lead_id: lead.id,
            p_preferred_rule_id: null,
            p_reason: `Automation rule: ${rule.name}`,
          });
          if (assignErr) throw new Error(assignErr.message);
          const firstRow = Array.isArray(assignData) ? assignData[0] : assignData;
          if (firstRow?.assigned_user_id) {
            summaryParts.push(`Assigned (${firstRow.strategy ?? "auto"})`);
            await dispatchN8nEvent({
              eventName: "lead.assigned",
              payload: {
                lead_id: lead.id,
                lead_code: lead.lead_code,
                assigned_to: firstRow.assigned_user_id,
                strategy: firstRow.strategy,
              },
              idempotencyKey: `${execIdemKey}:lead.assigned`,
              db: admin,
            });
          } else {
            summaryParts.push("No eligible counsellor for auto-assign");
          }
        } else if (type === "create_followup") {
          const delayHrs = Number(action.delay_hours ?? 1);
          const dueAt = new Date(Date.now() + delayHrs * 3600_000).toISOString();
          const { error: fuErr } = await admin.from("lead_followups").insert({
            lead_id: lead.id,
            assigned_to: lead.assigned_to ?? params.actorId ?? null,
            scheduled_at: dueAt,
            status: "pending",
            notes: String(action.notes ?? `Automated SLA follow-up (${rule.name})`),
            created_by: params.actorId ?? null,
          });
          if (fuErr) throw new Error(fuErr.message);
          summaryParts.push(`Follow-up scheduled (+${delayHrs}h)`);
        } else if (type === "whatsapp_template") {
          const tpl = String(action.template ?? "welcome_enquiry");
          const waRes = await dispatchWhatsappTemplate({
            leadId: lead.id as string,
            templateName: tpl,
            variables: [String(lead.full_name)],
            idempotencyKey: `${execIdemKey}:wa:${tpl}`,
            createdBy: params.actorId ?? null,
            db: admin,
          });
          summaryParts.push(`WhatsApp(${tpl}:${waRes.status})`);
        } else if (type === "dispatch_n8n") {
          const ev = String(action.event ?? params.triggerEvent);
          const n8nRes = await dispatchN8nEvent({
            eventName: ev,
            payload: {
              lead_id: lead.id,
              lead_code: lead.lead_code,
              full_name: lead.full_name,
              stage: lead.stage,
              assigned_to: lead.assigned_to,
            },
            idempotencyKey: `${execIdemKey}:n8n:${ev}`,
            db: admin,
          });
          if (n8nRes.failed > 0 && n8nRes.succeeded === 0) {
            execStatus = "failed";
            errMsg = "One or more n8n webhook deliveries failed";
          }
          summaryParts.push(
            n8nRes.skipped
              ? `n8n(${ev}:skipped)`
              : `n8n(${ev}:${n8nRes.succeeded}/${n8nRes.dispatched})`
          );
        }
      }
    } catch (err) {
      execStatus = "failed";
      errMsg = err instanceof Error ? err.message : "Rule execution error";
    }

    const summary = summaryParts.join(" · ") || "Executed";
    await admin.from("marketing_automation_executions").upsert(
      {
        rule_id: rule.id,
        lead_id: lead.id,
        trigger_event: params.triggerEvent,
        idempotency_key: execIdemKey,
        status: execStatus,
        attempts: prior ? 2 : 1,
        action_summary: summary,
        error_message: errMsg,
        executed_at: new Date().toISOString(),
        last_retried_at: prior ? new Date().toISOString() : null,
      },
      { onConflict: "idempotency_key" }
    );

    results.push({ ruleId: rule.id as string, status: execStatus, summary });
  }

  return results;
}

/** Retry a failed or retrying automation rule execution safely. */
export async function retryAutomationExecutionById(execId: string, actorId: string) {
  const admin = await resolveServerDbClient();
  const { data: exec } = await admin
    .from("marketing_automation_executions")
    .select("*")
    .eq("id", execId)
    .single();

  if (!exec) throw new Error("Automation execution record not found");
  if (!exec.lead_id) throw new Error("Lead reference missing for retry");

  await admin
    .from("marketing_automation_executions")
    .update({ status: "retrying", attempts: (exec.attempts ?? 1) + 1 })
    .eq("id", execId);

  return evaluateAutomationRulesForLead({
    triggerEvent: exec.trigger_event as Parameters<
      typeof evaluateAutomationRulesForLead
    >[0]["triggerEvent"],
    leadId: exec.lead_id as string,
    idempotencyBase: exec.idempotency_key as string,
    actorId,
    db: admin,
  });
}
