import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import type { LeadFilterInput } from "./schemas";

export interface LeadRow {
  id: string;
  lead_code: string;
  full_name: string;
  phone: string;
  phone_normalized: string | null;
  email: string | null;
  city: string | null;
  source: string;
  source_id: string | null;
  source_name: string | null;
  initial_source_name: string | null;
  campaign_id: string | null;
  campaign_name: string | null;
  initial_campaign_id: string | null;
  initial_campaign_name: string | null;
  adset_name: string | null;
  ad_name: string | null;
  interested_course_id: string | null;
  course_title: string | null;
  assigned_to: string | null;
  assigned_to_name: string | null;
  stage: string;
  priority: string;
  expected_value_inr: number;
  lost_reason: string | null;
  notes: string | null;
  converted_student_id: string | null;
  converted_at: string | null;
  is_archived: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadActivityItem {
  id: string;
  activity_type: string;
  summary: string;
  metadata: Record<string, unknown>;
  created_at: string;
  actor_name: string;
}

export interface LeadStageHistoryItem {
  id: string;
  from_stage: string | null;
  to_stage: string;
  reason: string | null;
  created_at: string;
  changed_by_name: string;
}

export interface LeadAssignmentHistoryItem {
  id: string;
  from_name: string | null;
  to_name: string | null;
  assigned_by_name: string;
  reason: string | null;
  created_at: string;
}

export interface LeadFollowUpItem {
  id: string;
  scheduled_at: string;
  reminder_at: string | null;
  channel: string;
  status: string;
  outcome: string | null;
  notes: string | null;
  assigned_to_name: string;
}

export interface LeadFormOptions {
  courses: Array<{ id: string; code: string; title: string; base_fee_inr: number }>;
  sources: Array<{ id: string; slug: string; name: string; platform: string }>;
  campaigns: Array<{ id: string; name: string; platform: string; adset_name: string | null; ad_name: string | null }>;
  counsellors: Array<{ id: string; full_name: string; role_name: string }>;
}

const LEAD_SELECT = `
  id,
  lead_code,
  full_name,
  phone,
  phone_normalized,
  email,
  city,
  source,
  source_id,
  campaign_id,
  initial_campaign_id,
  initial_source_id,
  adset_name,
  ad_name,
  interested_course_id,
  assigned_to,
  stage,
  priority,
  expected_value_inr,
  lost_reason,
  notes,
  converted_student_id,
  converted_at,
  is_archived,
  created_by,
  created_at,
  updated_at,
  courses:interested_course_id ( title ),
  source_ref:source_id ( name ),
  initial_source_ref:initial_source_id ( name ),
  campaign_ref:campaign_id ( name ),
  initial_campaign_ref:initial_campaign_id ( name ),
  assignee:assigned_to ( full_name )
`;

function pickRel<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function mapLeadRow(row: Record<string, unknown>): LeadRow {
  const course = pickRel(row.courses as { title?: string } | null);
  const src = pickRel(row.source_ref as { name?: string } | null);
  const initSrc = pickRel(row.initial_source_ref as { name?: string } | null);
  const camp = pickRel(row.campaign_ref as { name?: string } | null);
  const initCamp = pickRel(row.initial_campaign_ref as { name?: string } | null);
  const assignee = pickRel(row.assignee as { full_name?: string } | null);

  return {
    id: String(row.id),
    lead_code: String(row.lead_code),
    full_name: String(row.full_name),
    phone: String(row.phone),
    phone_normalized: (row.phone_normalized as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    city: (row.city as string | null) ?? null,
    source: String(row.source),
    source_id: (row.source_id as string | null) ?? null,
    source_name: src?.name ?? null,
    initial_source_name: initSrc?.name ?? null,
    campaign_id: (row.campaign_id as string | null) ?? null,
    campaign_name: camp?.name ?? null,
    initial_campaign_id: (row.initial_campaign_id as string | null) ?? null,
    initial_campaign_name: initCamp?.name ?? null,
    adset_name: (row.adset_name as string | null) ?? null,
    ad_name: (row.ad_name as string | null) ?? null,
    interested_course_id: (row.interested_course_id as string | null) ?? null,
    course_title: course?.title ?? null,
    assigned_to: (row.assigned_to as string | null) ?? null,
    assigned_to_name: assignee?.full_name ?? null,
    stage: String(row.stage),
    priority: String(row.priority),
    expected_value_inr: Number(row.expected_value_inr ?? 0),
    lost_reason: (row.lost_reason as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    converted_student_id: (row.converted_student_id as string | null) ?? null,
    converted_at: (row.converted_at as string | null) ?? null,
    is_archived: Boolean(row.is_archived),
    created_by: (row.created_by as string | null) ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

/** Query paginated leads with search, filters, and RLS enforcement. */
export async function listLeads(filter: LeadFilterInput) {
  await requireAnyPermission(["crm.leads.view", "crm.leads.view_all", "crm:read", "crm:read_all"]);
  const supabase = await createClient();

  let query = supabase
    .from("leads")
    .select(LEAD_SELECT, { count: "exact" })
    .eq("is_archived", filter.archived === "archived")
    .order("created_at", { ascending: false });

  if (filter.search) {
    const term = sanitizePostgrestSearch(filter.search);
    const normalized = normalizeIndianPhone(filter.search);
    if (term && normalized) {
      query = query.or(
        `full_name.ilike.%${term}%,phone.ilike.%${term}%,phone_normalized.eq.${normalized},email.ilike.%${term}%,lead_code.ilike.%${term}%`
      );
    } else if (term) {
      query = query.or(
        `full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,lead_code.ilike.%${term}%`
      );
    } else if (normalized) {
      query = query.eq("phone_normalized", normalized);
    }
  }

  if (filter.stage && filter.stage !== "all") query = query.eq("stage", filter.stage);
  if (filter.priority && filter.priority !== "all") query = query.eq("priority", filter.priority);
  if (filter.source && filter.source !== "all") query = query.eq("source", filter.source);
  if (filter.courseId && filter.courseId !== "all") {
    query = query.eq("interested_course_id", filter.courseId);
  }
  if (filter.assignedTo === "unassigned") {
    query = query.is("assigned_to", null);
  } else if (filter.assignedTo && filter.assignedTo !== "all") {
    query = query.eq("assigned_to", filter.assignedTo);
  }

  const from = (filter.page - 1) * filter.pageSize;
  const to = from + filter.pageSize - 1;
  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw new Error(`Failed to load leads: ${error.message}`);
  }

  return {
    rows: (data ?? []).map((row) => mapLeadRow(row as unknown as Record<string, unknown>)),
    totalCount: count ?? 0,
  };
}

/** Load single lead details, activity log, stage history, assignment history, and follow-ups. */
export async function getLeadById(leadId: string) {
  await requireAnyPermission(["crm.leads.view", "crm.leads.view_all", "crm:read", "crm:read_all"]);
  const supabase = await createClient();

  const [leadRes, actRes, stageRes, assignRes, followUpRes] = await Promise.all([
    supabase.from("leads").select(LEAD_SELECT).eq("id", leadId).single(),
    supabase
      .from("lead_activities")
      .select("id, activity_type, summary, metadata, created_at, actor:actor_id(full_name)")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("lead_stage_history")
      .select("id, from_stage, to_stage, reason, created_at, actor:changed_by(full_name)")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false }),
    supabase
      .from("lead_assignment_history")
      .select(
        "id, reason, created_at, from_user:from_assigned_to(full_name), to_user:to_assigned_to(full_name), actor:assigned_by(full_name)"
      )
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false }),
    supabase
      .from("follow_ups")
      .select("id, scheduled_at, reminder_at, channel, status, outcome, notes, assignee:assigned_to(full_name)")
      .eq("lead_id", leadId)
      .order("scheduled_at", { ascending: false }),
  ]);

  if (leadRes.error || !leadRes.data) {
    return null;
  }

  const activities: LeadActivityItem[] = (actRes.data ?? []).map((a) => {
    const actor = pickRel(a.actor as { full_name?: string } | null);
    return {
      id: a.id,
      activity_type: a.activity_type,
      summary: a.summary,
      metadata: (a.metadata as Record<string, unknown>) ?? {},
      created_at: a.created_at,
      actor_name: actor?.full_name ?? "System",
    };
  });

  const stageHistory: LeadStageHistoryItem[] = (stageRes.data ?? []).map((s) => {
    const actor = pickRel(s.actor as { full_name?: string } | null);
    return {
      id: s.id,
      from_stage: s.from_stage,
      to_stage: s.to_stage,
      reason: s.reason,
      created_at: s.created_at,
      changed_by_name: actor?.full_name ?? "System",
    };
  });

  const assignmentHistory: LeadAssignmentHistoryItem[] = (assignRes.data ?? []).map((h) => {
    const fromUser = pickRel(h.from_user as { full_name?: string } | null);
    const toUser = pickRel(h.to_user as { full_name?: string } | null);
    const actor = pickRel(h.actor as { full_name?: string } | null);
    return {
      id: h.id,
      from_name: fromUser?.full_name ?? "Unassigned",
      to_name: toUser?.full_name ?? "Unassigned",
      assigned_by_name: actor?.full_name ?? "System",
      reason: h.reason,
      created_at: h.created_at,
    };
  });

  const followUps: LeadFollowUpItem[] = (followUpRes.data ?? []).map((f) => {
    const assignee = pickRel(f.assignee as { full_name?: string } | null);
    return {
      id: f.id,
      scheduled_at: f.scheduled_at,
      reminder_at: f.reminder_at,
      channel: f.channel,
      status: f.status,
      outcome: f.outcome,
      notes: f.notes,
      assigned_to_name: assignee?.full_name ?? "Unassigned",
    };
  });

  return {
    lead: mapLeadRow(leadRes.data as unknown as Record<string, unknown>),
    activities,
    stageHistory,
    assignmentHistory,
    followUps,
  };
}

/** Load dropdown options (courses, lead sources, campaigns, active staff counsellors). */
export async function getLeadFormOptions(): Promise<LeadFormOptions> {
  await requireAnyPermission(["crm.leads.view", "crm.leads.view_all", "crm:read"]);
  const supabase = await createClient();

  const [coursesRes, sourcesRes, campaignsRes, profilesRes] = await Promise.all([
    supabase
      .from("courses")
      .select("id, code, title, base_fee_inr")
      .eq("is_active", true)
      .order("title", { ascending: true }),
    supabase
      .from("lead_sources")
      .select("id, slug, name, platform")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("campaigns")
      .select("id, name, platform, adset_name, ad_name")
      .order("created_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, full_name, roles(name)")
      .eq("is_active", true)
      .order("full_name", { ascending: true }),
  ]);

  if (coursesRes.error) throw new Error(coursesRes.error.message);
  if (sourcesRes.error) throw new Error(sourcesRes.error.message);
  if (campaignsRes.error) throw new Error(campaignsRes.error.message);
  if (profilesRes.error) throw new Error(profilesRes.error.message);

  return {
    courses: (coursesRes.data ?? []).map((c) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      base_fee_inr: Number(c.base_fee_inr ?? 0),
    })),
    sources: sourcesRes.data ?? [],
    campaigns: campaignsRes.data ?? [],
    counsellors: (profilesRes.data ?? []).map((p) => {
      const role = pickRel(p.roles as { name?: string } | null);
      return {
        id: p.id,
        full_name: p.full_name,
        role_name: role?.name ?? "Staff",
      };
    }),
  };
}
