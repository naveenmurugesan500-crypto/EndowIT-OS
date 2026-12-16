import "server-only";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export interface AuditLogInput {
  actorId: string | null;
  module: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
}

/** Write an immutable audit entry to public.audit_logs. */
export async function writeAuditLog(input: AuditLogInput): Promise<void> {
  const supabase = await createClient();
  const requestHeaders = await headers();
  const ipAddress =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    requestHeaders.get("x-real-ip") ??
    null;
  const userAgent = requestHeaders.get("user-agent") ?? null;

  const { error } = await supabase.from("audit_logs").insert({
    actor_id: input.actorId,
    module: input.module,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    old_data: input.oldData ?? null,
    new_data: input.newData ?? null,
    ip_address: ipAddress,
    user_agent: userAgent,
  });

  if (error) {
    throw new Error(`Failed to write audit log: ${error.message}`);
  }
}
