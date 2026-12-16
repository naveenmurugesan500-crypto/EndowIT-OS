import "server-only";
import { createClient } from "@/lib/supabase/server";

export interface BranchOption {
  id: string;
  code: string;
  name: string;
  city: string;
}

/** List active branches accessible to the current user (enforced via PostgreSQL RLS). */
export async function listAccessibleBranches(): Promise<BranchOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branches")
    .select("id, code, name, city")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load accessible branches: ${error.message}`);
  }

  return (data ?? []) as BranchOption[];
}
