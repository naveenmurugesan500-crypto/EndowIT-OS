import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import { LEAD_STAGES, type LeadStageKey } from "@/modules/crm/constants";
import type { PipelineFilterInput } from "./schemas";

export interface PipelineCardItem {
  id: string;
  lead_code: string;
  full_name: string;
  phone: string;
  phone_normalized: string | null;
  stage: LeadStageKey;
  priority: string;
  source: string;
  expected_value_inr: number;
  course_title: string | null;
  assigned_to: string | null;
  assigned_to_name: string | null;
  converted_student_id: string | null;
  created_by: string | null;
  updated_at: string;
}

export interface PipelineColumnData {
  key: LeadStageKey;
  label: string;
  color: string;
  items: PipelineCardItem[];
  totalValueInr: number;
}

function pickRel<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

/** Load active leads grouped into the 10 Kanban pipeline stages under RLS. */
export async function getPipelineBoardData(filter: PipelineFilterInput) {
  await requireAnyPermission(["crm.pipeline.view", "crm.leads.view", "crm:read"]);
  const supabase = await createClient();

  let query = supabase
    .from("leads")
    .select(
      `
      id,
      lead_code,
      full_name,
      phone,
      phone_normalized,
      stage,
      priority,
      source,
      expected_value_inr,
      assigned_to,
      converted_student_id,
      created_by,
      updated_at,
      courses:interested_course_id ( title ),
      assignee:assigned_to ( full_name )
    `
    )
    .eq("is_archived", false)
    .order("updated_at", { ascending: false })
    .limit(400);

  if (filter.search) {
    const term = sanitizePostgrestSearch(filter.search);
    const normalized = normalizeIndianPhone(filter.search);
    if (term && normalized) {
      query = query.or(
        `full_name.ilike.%${term}%,phone.ilike.%${term}%,phone_normalized.eq.${normalized},lead_code.ilike.%${term}%`
      );
    } else if (term) {
      query = query.or(
        `full_name.ilike.%${term}%,phone.ilike.%${term}%,lead_code.ilike.%${term}%`
      );
    } else if (normalized) {
      query = query.eq("phone_normalized", normalized);
    }
  }

  if (filter.priority !== "all") query = query.eq("priority", filter.priority);
  if (filter.source !== "all") query = query.eq("source", filter.source);
  if (filter.courseId !== "all") query = query.eq("interested_course_id", filter.courseId);
  if (filter.assignedTo === "unassigned") {
    query = query.is("assigned_to", null);
  } else if (filter.assignedTo !== "all") {
    query = query.eq("assigned_to", filter.assignedTo);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load pipeline board: ${error.message}`);
  }

  const columnsMap = new Map<LeadStageKey, PipelineColumnData>();
  for (const stage of LEAD_STAGES) {
    columnsMap.set(stage.key, {
      key: stage.key,
      label: stage.label,
      color: stage.color,
      items: [],
      totalValueInr: 0,
    });
  }

  for (const row of data ?? []) {
    const course = pickRel(row.courses as { title?: string } | null);
    const assignee = pickRel(row.assignee as { full_name?: string } | null);
    const stageKey = (columnsMap.has(row.stage as LeadStageKey)
      ? row.stage
      : "new_lead") as LeadStageKey;

    const card: PipelineCardItem = {
      id: row.id,
      lead_code: row.lead_code,
      full_name: row.full_name,
      phone: row.phone,
      phone_normalized: row.phone_normalized,
      stage: stageKey,
      priority: row.priority,
      source: row.source,
      expected_value_inr: Number(row.expected_value_inr ?? 0),
      course_title: course?.title ?? null,
      assigned_to: row.assigned_to,
      assigned_to_name: assignee?.full_name ?? null,
      converted_student_id: row.converted_student_id,
      created_by: row.created_by,
      updated_at: row.updated_at,
    };

    const col = columnsMap.get(stageKey);
    if (col) {
      col.items.push(card);
      col.totalValueInr += card.expected_value_inr;
    }
  }

  return Array.from(columnsMap.values());
}
