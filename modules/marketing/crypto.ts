import { createHash, createHmac, timingSafeEqual } from "crypto";

/** Mask a secret string before returning configuration state to any client component. */
export function maskSecret(secret: string | null | undefined): string | null {
  if (!secret) return null;
  const trimmed = secret.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 6) return "••••••";
  return `${trimmed.slice(0, 3)}••••••••${trimmed.slice(-4)}`;
}

/** Compute SHA-256 hex digest for idempotency keys, payload hashes, or API key storage. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Generate HMAC-SHA256 signature (`sha256=<hex>`) for outbound n8n webhook verification. */
export function signHmacSha256(payload: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(payload, "utf8").digest("hex")}`;
}

/** Verify an incoming `X-Hub-Signature-256` or `X-EndowIT-Signature` header safely. */
export function verifyHmacSha256(
  rawBody: string,
  headerValue: string | null | undefined,
  secret: string | null | undefined
): boolean {
  if (!headerValue || !secret) return false;
  const normalizedHeader = headerValue.trim().toLowerCase();
  const expected = signHmacSha256(rawBody, secret).toLowerCase();
  if (normalizedHeader.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(normalizedHeader, "utf8"), Buffer.from(expected, "utf8"));
}

/** Constant-time string comparison for webhook challenge tokens and shared API secrets. */
export function safeTokenEquals(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** Redact personal information (email/phone/tokens) from logged webhook JSON payloads. */
export function sanitizeWebhookPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(payload)) {
    const lk = key.toLowerCase();
    if (lk.includes("token") || lk.includes("secret") || lk.includes("password") || lk.includes("key")) {
      copy[key] = "[REDACTED]";
    } else if (lk.includes("phone") || lk.includes("mobile")) {
      const s = String(val ?? "");
      copy[key] = s.length > 4 ? `${"X".repeat(s.length - 4)}${s.slice(-4)}` : "XXXX";
    } else if (lk.includes("email")) {
      const s = String(val ?? "");
      const [user, dom] = s.split("@");
      copy[key] = dom ? `${(user ?? "").slice(0, 2)}***@${dom}` : "[REDACTED]";
    } else {
      copy[key] = val;
    }
  }
  return copy;
}

// Lightweight in-memory sliding-window rate limiter per client IP / endpoint
const rateBuckets = new Map<string, number[]>();

export function checkSlidingRateLimit(
  bucketKey: string,
  maxRequests = 60,
  windowMs = 60_000
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateBuckets.get(bucketKey) ?? []).filter((ts) => ts > cutoff);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(bucketKey, timestamps);
    return { allowed: false, remaining: 0 };
  }
  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  return { allowed: true, remaining: Math.max(maxRequests - timestamps.length, 0) };
}
