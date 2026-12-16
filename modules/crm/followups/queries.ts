import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { getISTTodayUtcRange } from "@/lib/utils/date";
import type { FollowUpFilterInput } from "./schemas";

export interface FollowUpRow {
  id: string;
  lead_id: string;
  lead_code: string;
  lead_name: string;
  lead_phone: string;
  assigned_to: string;
  assigned_to_name: string;
  scheduled_at: string;
  reminder_at: string | null;
  channel: string;
  status: string;
  outcome: string | null;
  notes: string | null;
  completed_at: string | null;
  is_overdue: boolean;
}

export interface CounsellorFollowUpStat {
  counsellorId: string;
  counsellorName: string;
  total: number;
  pending: number;
  today: number;
  overdue: number;
  completed: number;
}

function pickRel<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

/** Load follow-ups across Today, Upcoming, Overdue, Completed buckets + counsellor-wise report. */
export async function listFollowUpsData(filter: FollowUpFilterInput) {
  await requireAnyPermission(["crm.followups.view", "crm.leads.view", "crm:read"]);
  const supabase = await createClient();

  const { startUtc, endUtc } = getISTTodayUtcRange();
  const nowIso = new Date().toISOString();

  // Fetch accessible follow-ups (RLS enforced) to compute bucket counts & counsellor stats accurately
  let query = supabase
    .from("follow_ups")
    .select(
      `
      id,
      lead_id,
      assigned_to,
      scheduled_at,
      reminder_at,
      channel,
      status,
      outcome,
      notes,
      completed_at,
      leads:lead_id ( lead_code, full_name, phone, phone_normalized ),
      assignee:assigned_to ( full_name )
    `
    )
    .order("scheduled_at", { ascending: true })
    .limit(500);

  if (filter.assignedTo !== "all") {
    query = query.eq("assigned_to", filter.assignedTo);
  }
  if (filter.channel !== "all") {
    query = query.eq("channel", filter.channel);
  }

  const [followUpsRes, leadsOptionsRes] = await Promise.all([
    query,
    supabase
      .from("leads")
      .select("id, lead_code, full_name, phone_normalized, assigned_to")
      .eq("is_archived", false)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (followUpsRes.error) {
    throw new Error(`Failed to load follow-ups: ${followUpsRes.error.message}`);
  }
  if (leadsOptionsRes.error) {
    throw new Error(`Failed to load leads for follow-up form: ${leadsOptionsRes.error.message}`);
  }

  const allMapped: FollowUpRow[] = (followUpsRes.data ?? []).map((item) => {
    const lead = pickRel(
      item.leads as {
        lead_code?: string;
        full_name?: string;
        phone?: string;
        phone_normalized?: string | null;
      } | null
    );
    const assignee = pickRel(item.assignee as { full_name?: string } | null);
    const isOverdue = item.status === "pending" && item.scheduled_at < nowIso;

    return {
      id: item.id,
      lead_id: item.lead_id,
      lead_code: lead?.lead_code ?? "—",
      lead_name: lead?.full_name ?? "Unknown Lead",
      lead_phone: lead?.phone_normalized ?? lead?.phone ?? "—",
      assigned_to: item.assigned_to,
      assigned_to_name: assignee?.full_name ?? "Unassigned",
      scheduled_at: item.scheduled_at,
      reminder_at: item.reminder_at,
      channel: item.channel,
      status: item.status,
      outcome: item.outcome,
      notes: item.notes,
      completed_at: item.completed_at,
      is_overdue: isOverdue,
    };
  });

  const bucketCounts = {
    today: 0,
    upcoming: 0,
    overdue: 0,
    completed: 0,
    all: allMapped.length,
  };

  const statsMap = new Map<string, CounsellorFollowUpStat>();

  for (const row of allMapped) {
    const isToday = row.status === "pending" && row.scheduled_at >= startUtc && row.scheduled_at <= endUtc;
    const isOverdue = row.status === "pending" && row.scheduled_at < nowIso;
    const isUpcoming = row.status === "pending" && row.scheduled_at > endUtc;
    const isCompleted = row.status === "completed";

    if (isToday) bucketCounts.today++;
    if (isOverdue) bucketCounts.overdue++;
    if (isUpcoming) bucketCounts.upcoming++;
    if (isCompleted) bucketCounts.completed++;

    const current = statsMap.get(row.assigned_to) ?? {
      counsellorId: row.assigned_to,
      counsellorName: row.assigned_to_name,
      total: 0,
      pending: 0,
      today: 0,
      overdue: 0,
      completed: 0,
    };
    current.total++;
    if (row.status === "pending") current.pending++;
    if (isToday) current.today++;
    if (isOverdue) current.overdue++;
    if (isCompleted) current.completed++;
    statsMap.set(row.assigned_to, current);
  }

  let filtered = allMapped.filter((row) => {
    if (filter.bucket === "today") {
      return row.status === "pending" && row.scheduled_at >= startUtc && row.scheduled_at <= endUtc;
    }
    if (filter.bucket === "overdue") {
      return row.status === "pending" && row.scheduled_at < nowIso;
    }
    if (filter.bucket === "upcoming") {
      return row.status === "pending" && row.scheduled_at > endUtc;
    }
    if (filter.bucket === "completed") {
      return row.status === "completed";
    }
    return true;
  });

  if (filter.search) {
    const term = filter.search.toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.lead_name.toLowerCase().includes(term) ||
        r.lead_code.toLowerCase().includes(term) ||
        r.lead_phone.toLowerCase().includes(term) ||
        (r.notes ?? "").toLowerCase().includes(term)
    );
  }

  const totalCount = filtered.length;
  const startIdx = (filter.page - 1) * filter.pageSize;
  const pagedRows = filtered.slice(startIdx, startIdx + filter.pageSize);

  return {
    rows: pagedRows,
    totalCount,
    bucketCounts,
    counsellorStats: Array.from(statsMap.values()).sort((a, b) => b.total - a.total),
    leadChoices: (leadsOptionsRes.data ?? []).map((l) => ({
      id: l.id,
      lead_code: l.lead_code,
      full_name: l.full_name,
      phone: l.phone_normalized ?? "",
      assigned_to: l.assigned_to,
    })),
  };
}
