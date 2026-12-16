import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export function hasServiceRoleKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

/**
 * Resolve a Supabase client for authenticated server actions and background dispatchers:
 * uses the caller's authenticated RLS client first, falling back to admin client only when configured.
 */
export async function resolveServerDbClient(
  explicitClient?: SupabaseClient
): Promise<SupabaseClient> {
  if (explicitClient) return explicitClient;
  const sessionClient = await createClient();
  const {
    data: { user },
  } = await sessionClient.auth.getUser().catch(() => ({ data: { user: null } }));
  if (user) return sessionClient;
  if (hasServiceRoleKey()) return createAdminClient();
  throw new Error(
    "Authenticated user session or SUPABASE_SERVICE_ROLE_KEY is required."
  );
}

/**
 * Resolve a Supabase client for public webhook/capture endpoints:
 * uses service-role admin client when configured; otherwise allows ONLY verified
 * authenticated test sessions (governed by RLS) and returns null for unauthenticated calls.
 */
export async function resolveWebhookDbClient(): Promise<SupabaseClient | null> {
  if (hasServiceRoleKey()) {
    return createAdminClient();
  }
  try {
    const sessionClient = await createClient();
    const {
      data: { user },
    } = await sessionClient.auth.getUser();
    if (user) return sessionClient;
  } catch {
    // Ignore outside request scope
  }
  return null;
}
