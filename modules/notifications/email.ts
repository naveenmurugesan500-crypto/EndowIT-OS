import "server-only";
import { createClient } from "@/lib/supabase/server";
import { decryptSensitiveValue, encryptSensitiveValue, maskApiSecret } from "@/lib/security/pii-crypto";

export type EmailProviderType = "disconnected" | "resend" | "webhook_relay";

export interface EmailProviderPublicConfig {
  provider: EmailProviderType;
  is_active: boolean;
  from_name: string;
  from_email: string | null;
  reply_to_email: string | null;
  api_endpoint: string | null;
  secret_masked: string | null;
  has_env_resend_key: boolean;
  last_tested_at: string | null;
  last_test_status: string | null;
  last_error: string | null;
}

export interface DocumentEmailLogRow {
  id: string;
  document_type: "payslip" | "invoice";
  document_id: string;
  document_number: string | null;
  branch_id: string | null;
  recipient_email: string | null;
  recipient_name: string | null;
  provider: string;
  status: "queued" | "sent" | "failed" | "skipped_no_email" | "disconnected";
  idempotency_key: string | null;
  attempts: number;
  provider_message_id: string | null;
  error_message: string | null;
  last_attempt_at: string;
  sent_at: string | null;
  created_at: string;
}

export interface OrganizationSettingsRow {
  id: string;
  company_legal_name: string;
  company_short_name: string;
  company_gstin: string | null;
  company_pan: string | null;
  company_address: string;
  company_phone: string | null;
  company_email: string;
  company_website: string | null;
  default_invoice_terms: string;
  default_currency: string;
  primary_timezone: string;
  updated_at: string;
}

export async function getOrganizationSettings(): Promise<OrganizationSettingsRow> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("organization_settings")
    .select("*")
    .eq("singleton_key", "default")
    .maybeSingle();

  return (
    data ?? {
      id: "default",
      company_legal_name: "EndowIT Academy Pvt. Ltd.",
      company_short_name: "EndowIT Academy",
      company_gstin: null,
      company_pan: null,
      company_address: "Bengaluru, Karnataka, India",
      company_phone: null,
      company_email: "accounts@endowit.in",
      company_website: null,
      default_invoice_terms:
        "Payment due within 7 days of issue. Cheques payable to EndowIT Academy Pvt. Ltd.",
      default_currency: "INR",
      primary_timezone: "Asia/Kolkata",
      updated_at: new Date().toISOString(),
    }
  );
}

/** Read masked email provider settings without exposing server-side API keys to callers. */
export async function getEmailProviderPublicConfig(): Promise<EmailProviderPublicConfig> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("email_provider_settings")
    .select(
      "provider, is_active, from_name, from_email, reply_to_email, api_endpoint, secret_masked, last_tested_at, last_test_status, last_error"
    )
    .eq("singleton_key", "default")
    .maybeSingle();

  const hasEnvResend = Boolean(process.env.RESEND_API_KEY?.trim());

  if (!data) {
    return {
      provider: hasEnvResend ? "resend" : "disconnected",
      is_active: hasEnvResend,
      from_name: "EndowIT Academy",
      from_email: process.env.EMAIL_FROM_ADDRESS ?? null,
      reply_to_email: null,
      api_endpoint: null,
      secret_masked: hasEnvResend ? maskApiSecret(process.env.RESEND_API_KEY) : null,
      has_env_resend_key: hasEnvResend,
      last_tested_at: null,
      last_test_status: null,
      last_error: null,
    };
  }

  return {
    provider: (data.provider as EmailProviderType) ?? "disconnected",
    is_active: Boolean(data.is_active),
    from_name: data.from_name ?? "EndowIT Academy",
    from_email: data.from_email ?? null,
    reply_to_email: data.reply_to_email ?? null,
    api_endpoint: data.api_endpoint ?? null,
    secret_masked: data.secret_masked ?? null,
    has_env_resend_key: hasEnvResend,
    last_tested_at: data.last_tested_at ?? null,
    last_test_status: data.last_test_status ?? null,
    last_error: data.last_error ?? null,
  };
}

/** Server-only email dispatch engine supporting Resend REST API and authenticated Webhook Relay. */
export async function sendDocumentEmailWithLog(params: {
  documentType: "payslip" | "invoice";
  documentId: string;
  documentNumber: string;
  branchId: string | null;
  recipientEmail: string | null;
  recipientName: string;
  subject: string;
  htmlBody: string;
  textBody: string;
  attachmentFilename: string;
  attachmentPdf: Uint8Array;
  idempotencyKey: string;
  triggeredBy: string;
  allowRetryOverride?: boolean;
}): Promise<{
  status: "sent" | "failed" | "skipped_no_email" | "disconnected" | "already_sent";
  messageId?: string;
  error?: string;
}> {
  const supabase = await createClient();

  // Check existing log for idempotent duplicate-send protection
  const { data: existingLog } = await supabase
    .from("document_email_logs")
    .select("id, status, attempts")
    .eq("idempotency_key", params.idempotencyKey)
    .maybeSingle();

  if (existingLog?.status === "sent") {
    return { status: "already_sent" };
  }

  const nextAttempts = existingLog ? Number(existingLog.attempts ?? 1) + 1 : 1;

  const upsertLog = async (patch: {
    provider: string;
    status: "sent" | "failed" | "skipped_no_email" | "disconnected";
    providerMessageId?: string | null;
    errorMessage?: string | null;
    sentAt?: string | null;
  }) => {
    const payload = {
      document_type: params.documentType,
      document_id: params.documentId,
      document_number: params.documentNumber,
      branch_id: params.branchId,
      recipient_email: params.recipientEmail,
      recipient_name: params.recipientName,
      provider: patch.provider,
      status: patch.status,
      idempotency_key: params.idempotencyKey,
      attempts: nextAttempts,
      provider_message_id: patch.providerMessageId ?? null,
      error_message: patch.errorMessage ?? null,
      last_attempt_at: new Date().toISOString(),
      sent_at: patch.sentAt ?? null,
      triggered_by: params.triggeredBy,
    };

    if (existingLog?.id) {
      await supabase.from("document_email_logs").update(payload).eq("id", existingLog.id);
    } else {
      await supabase.from("document_email_logs").insert(payload);
    }
  };

  if (!params.recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.recipientEmail)) {
    await upsertLog({
      provider: "none",
      status: "skipped_no_email",
      errorMessage: "Recipient email address is missing or invalid.",
    });
    return { status: "skipped_no_email", error: "Recipient email is missing or invalid." };
  }

  const { data: cfg } = await supabase
    .from("email_provider_settings")
    .select("provider, is_active, from_name, from_email, reply_to_email, api_endpoint, secret_encrypted")
    .eq("singleton_key", "default")
    .maybeSingle();

  const envResendKey = process.env.RESEND_API_KEY?.trim() || null;
  const provider: EmailProviderType =
    cfg?.is_active && cfg?.provider && cfg.provider !== "disconnected"
      ? (cfg.provider as EmailProviderType)
      : envResendKey
        ? "resend"
        : "disconnected";

  if (provider === "disconnected") {
    await upsertLog({
      provider: "disconnected",
      status: "disconnected",
      errorMessage:
        "Email provider is disconnected. Configure Resend or Webhook Relay in Settings -> Notifications.",
    });
    return {
      status: "disconnected",
      error: "Email provider not configured in Settings -> Notifications.",
    };
  }

  let decryptedSecret: string | null = null;
  if (cfg?.secret_encrypted) {
    try {
      decryptedSecret = decryptSensitiveValue(cfg.secret_encrypted);
    } catch {
      await upsertLog({
        provider,
        status: "failed",
        errorMessage: "Unable to decrypt stored email provider API credential.",
      });
      return { status: "failed", error: "Failed to decrypt email provider credential." };
    }
  }

  const activeSecret = decryptedSecret || envResendKey;
  const fromName = cfg?.from_name || "EndowIT Academy";
  const fromEmail = cfg?.from_email || process.env.EMAIL_FROM_ADDRESS || "noreply@endowit.in";
  const pdfBase64 = Buffer.from(params.attachmentPdf).toString("base64");

  try {
    if (provider === "resend") {
      if (!activeSecret) {
        await upsertLog({
          provider: "resend",
          status: "disconnected",
          errorMessage: "Resend API key is not configured.",
        });
        return { status: "disconnected", error: "Resend API key not configured." };
      }

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${activeSecret}`,
          "Content-Type": "application/json",
          "Idempotency-Key": params.idempotencyKey,
        },
        body: JSON.stringify({
          from: `${fromName} <${fromEmail}>`,
          to: [params.recipientEmail],
          reply_to: cfg?.reply_to_email || undefined,
          subject: params.subject,
          html: params.htmlBody,
          text: params.textBody,
          attachments: [
            {
              filename: params.attachmentFilename,
              content: pdfBase64,
            },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });

      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) {
        const errMsg = body.message || `Resend HTTP ${res.status}`;
        await upsertLog({ provider: "resend", status: "failed", errorMessage: errMsg });
        return { status: "failed", error: errMsg };
      }

      await upsertLog({
        provider: "resend",
        status: "sent",
        providerMessageId: body.id ?? null,
        sentAt: new Date().toISOString(),
      });
      return { status: "sent", messageId: body.id };
    }

    // Webhook relay (e.g. n8n SMTP / SES / SendGrid node)
    if (!cfg?.api_endpoint) {
      await upsertLog({
        provider: "webhook_relay",
        status: "disconnected",
        errorMessage: "Webhook relay URL is missing.",
      });
      return { status: "disconnected", error: "Webhook relay endpoint URL not configured." };
    }

    const relayRes = await fetch(cfg.api_endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(activeSecret ? { Authorization: `Bearer ${activeSecret}` } : {}),
        "X-EndowIT-Idempotency-Key": params.idempotencyKey,
      },
      body: JSON.stringify({
        event: `${params.documentType}.email`,
        documentType: params.documentType,
        documentId: params.documentId,
        documentNumber: params.documentNumber,
        from: { name: fromName, email: fromEmail },
        to: { name: params.recipientName, email: params.recipientEmail },
        subject: params.subject,
        text: params.textBody,
        html: params.htmlBody,
        attachment: {
          filename: params.attachmentFilename,
          contentType: "application/pdf",
          base64: pdfBase64,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!relayRes.ok) {
      const textErr = (await relayRes.text().catch(() => "")).slice(0, 240);
      const errMsg = `Relay HTTP ${relayRes.status}${textErr ? `: ${textErr}` : ""}`;
      await upsertLog({ provider: "webhook_relay", status: "failed", errorMessage: errMsg });
      return { status: "failed", error: errMsg };
    }

    const relayBody = (await relayRes.json().catch(() => ({}))) as { messageId?: string };
    await upsertLog({
      provider: "webhook_relay",
      status: "sent",
      providerMessageId: relayBody.messageId ?? null,
      sentAt: new Date().toISOString(),
    });
    return { status: "sent", messageId: relayBody.messageId };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Network failure dispatching email";
    await upsertLog({ provider, status: "failed", errorMessage: errMsg });
    return { status: "failed", error: errMsg };
  }
}

/** Encrypt email provider API secret cleanly before storing in DB. */
export function prepareEmailProviderSecret(rawSecret: string | undefined): {
  secretEncrypted?: string;
  secretMasked?: string;
} {
  const trimmed = rawSecret?.trim();
  if (!trimmed) return {};
  return {
    secretEncrypted: encryptSensitiveValue(trimmed),
    secretMasked: maskApiSecret(trimmed) ?? "••••••",
  };
}
