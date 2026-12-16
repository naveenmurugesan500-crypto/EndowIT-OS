import "server-only";
import { hasExplicitPiiEncryptionKey } from "@/lib/security/pii-crypto";

export function hasExplicitPiiKey(): boolean {
  return hasExplicitPiiEncryptionKey();
}
