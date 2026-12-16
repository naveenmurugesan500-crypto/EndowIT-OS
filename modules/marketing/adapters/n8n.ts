import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sanitizeWebhookPayload, sha256Hex, signHmacSha256 } from "@/modules/marketing/crypto";
import { resolveServerDbClient } from "@/modules/marketing/db";

export interface DispatchN8nResult {
  dispatched: number;
  succeeded: number;
  failed: number;
  skipped: boolean;
  reason?: string;
}

interface IntegrationRow {
  status: string;
  config: Record<string, unknown> | null;
  secrets_payload: Record<string, unknown> | null;
}

/**
 * Dispatch an event payload to matching active `webhook_subscriptions` and/or
 * the configured global n8n base webhook URL, using HMAC-SHA256 signing and
 * idempotency keys stored in `automation_logs`.
 */
export async function dispatchN8nEvent(params: {
  eventName: string;
  payload: Record<string, unknown>;
  idempotencyKey?: string;
  db?: SupabaseClient;
}): Promise<DispatchN8nResult> {
  const admin = await resolveServerDbClient(params.db);
  const baseKey =
    params.idempotencyKey ??
    sha256Hex(`${params.eventName}:${JSON.stringify(params.payload)}:${Date.now()}`);

  const [{ data: integration }, { data: subscriptions }] = await Promise.all([
    admin
      .from("marketing_integrations")
      .select("status, config, secrets_payload")
      .eq("provider", "n8n")
      .maybeSingle<IntegrationRow>(),
    admin
      .from("webhook_subscriptions")
      .select("id, name, target_url, event_name, is_active")
      .eq("is_active", true)
      .in("event_name", [params.eventName, "*"]),
  ]);

  const config = integration?.config ?? {};
  const secrets = integration?.secrets_payload ?? {};
  const globalUrl =
    typeof config.base_webhook_url === "string" && config.base_webhook_url.trim()
      ? config.base_webhook_url.trim()
      : null;
  const globalSecret =
    (typeof secrets.signing_secret === "string" && secrets.signing_secret.trim()) ||
    process.env.N8N_WEBHOOK_SECRET ||
    "";
  const timeoutMs =
    typeof config.timeout_ms === "number" && config.timeout_ms >= 1000
      ? Math.min(config.timeout_ms, 30_000)
      : 8000;

  const targets: Array<{ subscriptionId: string | null; url: string }> = (subscriptions ?? []).map(
    (sub) => ({ subscriptionId: sub.id as string, url: sub.target_url as string })
  );

  if (globalUrl && !targets.some((t) => t.url === globalUrl)) {
    targets.push({ subscriptionId: null, url: globalUrl });
  }

  if (targets.length === 0) {
    return {
      dispatched: 0,
      succeeded: 0,
      failed: 0,
      skipped: true,
      reason: "No active webhook subscriptions or n8n base webhook URL configured",
    };
  }

  const envelope = {
    event: params.eventName,
    timestamp: new Date().toISOString(),
    data: params.payload,
  };
  const bodyStr = JSON.stringify(envelope);
  const sanitized = sanitizeWebhookPayload(params.payload);

  let succeeded = 0;
  let failed = 0;

  for (const [idx, target] of targets.entries()) {
    const targetKey = `${baseKey}:${target.subscriptionId ?? `global:${idx}`}`;
    // Prevent duplicate outbound dispatches for the same idempotency key
    const { data: existingLog } = await admin
      .from("automation_logs")
      .select("id, success")
      .eq("idempotency_key", targetKey)
      .maybeSingle();

    if (existingLog?.success) {
      succeeded += 1;
      continue;
    }

    const signature = globalSecret ? signHmacSha256(bodyStr, globalSecret) : null;
    let statusCode: number | null = null;
    let success = false;
    let errorMessage: string | null = null;

    try {
      const res = await fetch(target.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-EndowIT-Event": params.eventName,
          "X-EndowIT-Idempotency-Key": targetKey,
          ...(signature ? { "X-EndowIT-Signature": signature } : {}),
        },
        body: bodyStr,
        signal: AbortSignal.timeout(timeoutMs),
      });
      statusCode = res.status;
      success = res.ok;
      if (!res.ok) {
        errorMessage = `HTTP ${res.status} ${res.statusText}`;
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : "Webhook delivery failed";
    }

    if (success) {
      succeeded += 1;
      if (target.subscriptionId) {
        await admin
          .from("webhook_subscriptions")
          .update({ last_triggered_at: new Date().toISOString() })
          .eq("id", target.subscriptionId);
      }
    } else {
      failed += 1;
    }

    await admin.from("automation_logs").upsert(
      {
        subscription_id: target.subscriptionId,
        event_name: params.eventName,
        direction: "outbound",
        payload: sanitized,
        status_code: statusCode,
        success,
        error_message: errorMessage,
        idempotency_key: targetKey,
        attempt_count: existingLog ? 2 : 1,
        retryable: !success,
      },
      { onConflict: "idempotency_key" }
    );
  }

  return {
    dispatched: targets.length,
    succeeded,
    failed,
    skipped: false,
  };
}
