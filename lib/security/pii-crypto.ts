import "server-only";
import crypto from "crypto";

const CIPHER_ALGO = "aes-256-gcm";
const FORMAT_PREFIX = "v1";

/**
 * Derive the 32-byte AES-256-GCM key strictly from server environment configuration.
 * Prefers PII_ENCRYPTION_KEY, falling back only to server-only secrets outside public bundles.
 */
function resolveServerEncryptionKey(): { key: Buffer; configuredExplicitly: boolean } {
  const explicitKey = process.env.PII_ENCRYPTION_KEY?.trim();
  if (explicitKey) {
    return {
      key: crypto.createHash("sha256").update(explicitKey, "utf8").digest(),
      configuredExplicitly: true,
    };
  }

  const secondaryServerSecret =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.N8N_WEBHOOK_SECRET?.trim();

  if (secondaryServerSecret) {
    return {
      key: crypto
        .createHash("sha256")
        .update(`endowit-pii-derive:${secondaryServerSecret}`, "utf8")
        .digest(),
      configuredExplicitly: false,
    };
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "PII_ENCRYPTION_KEY environment variable is required to encrypt or decrypt sensitive employee PII in production."
    );
  }

  // Test/local-only deterministic fallback when running offline Vitest without .env secrets
  return {
    key: crypto
      .createHash("sha256")
      .update("endowit-local-test-key-configure-PII_ENCRYPTION_KEY-in-prod", "utf8")
      .digest(),
    configuredExplicitly: false,
  };
}

/** Whether a dedicated PII_ENCRYPTION_KEY is explicitly configured in the server runtime. */
export function hasExplicitPiiEncryptionKey(): boolean {
  return Boolean(process.env.PII_ENCRYPTION_KEY?.trim());
}

/** Encrypt a sensitive string using AES-256-GCM with a random 96-bit IV. */
export function encryptSensitiveValue(plaintext: string): string {
  const normalized = plaintext.trim();
  if (!normalized) {
    throw new Error("Cannot encrypt empty sensitive value");
  }
  const { key } = resolveServerEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(CIPHER_ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(normalized, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${FORMAT_PREFIX}:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/** Decrypt a versioned AES-256-GCM ciphertext produced by encryptSensitiveValue(). */
export function decryptSensitiveValue(payload: string | null | undefined): string | null {
  if (!payload) return null;
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== FORMAT_PREFIX) {
    throw new Error("Invalid encrypted PII payload format");
  }
  const [, ivHex, tagHex, ctHex] = parts;
  const { key } = resolveServerEncryptionKey();
  const decipher = crypto.createDecipheriv(CIPHER_ALGO, key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ctHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/** Strip spaces/hyphens from Aadhaar and verify 12-digit numeric structure. */
export function normalizeAadhaarNumber(input: string): string | null {
  const digits = input.replace(/[\s-]+/g, "");
  return /^\d{12}$/.test(digits) ? digits : null;
}

/** Format an Aadhaar number or last-4 into strict UI mask (XXXX-XXXX-1234). */
export function maskAadhaarDisplay(last4OrFull: string | null | undefined): string | null {
  if (!last4OrFull) return null;
  const digits = last4OrFull.replace(/\D/g, "");
  if (digits.length < 4) return "XXXX-XXXX-XXXX";
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

/** Mask an email address for non-sensitive directory displays. */
export function maskEmailAddress(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 1) return "***@***";
  return `${trimmed.slice(0, 2)}***${trimmed.slice(atIdx)}`;
}

/** Normalize an Indian IFSC code and check ^[A-Z]{4}0[A-Z0-9]{6}$. */
export function normalizeIndianIfsc(input: string): string | null {
  const clean = input.replace(/\s+/g, "").toUpperCase();
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean) ? clean : null;
}

/** Validate a secret preview mask without leaking raw tokens. */
export function maskApiSecret(secret: string | null | undefined): string | null {
  if (!secret) return null;
  const trimmed = secret.trim();
  if (trimmed.length <= 6) return "••••••";
  return `${trimmed.slice(0, 3)}••••••${trimmed.slice(-4)}`;
}
