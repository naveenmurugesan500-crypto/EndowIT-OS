import "server-only";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission } from "@/lib/auth/session";
import { LEAD_STAGES, type LeadStageKey } from "@/modules/crm/constants";

export interface CrmAnalyticsData {
  kpis: {
    totalLeads: number;
    newLeads: number;
    todaysFollowUps: number;
    overdueFollowUps: number;
    interestedLeads: number;
    enrolledStudents: number;
    lostLeads: number;
    conversionRatePct: number;
  };
  sourceBreakdown: Array<{ source: string; count: number; enrolled: number; conversionPct: number }>;
  courseDistribution: Array<{ course: string; count: number; expectedValueInr: number }>;
  counsellorPerformance: Array<{
    counsellor: string;
    total: number;
    interested: number;
    enrolled: number;
    lost: number;
    conversionPct: number;
    pendingFollowUps: number;
  }>;
  pipelineDistribution: Array<{
    stage: LeadStageKey;
    label: string;
    count: number;
    expectedValueInr: number;
  }>;
  dailyTrends: Array<{ dateIst: string; count: number }>;
}

interface RpcAnalyticsPayload {
  kpis?: {
    total_leads?: number;
    new_leads?: number;
    todays_followups?: number;
    overdue_followups?: number;
    interested_leads?: number;
    enrolled_students?: number;
    lost_leads?: number;
  };
  sources?: Array<{ source: string; count: number; enrolled: number }>;
  courses?: Array<{ course: string; count: number; expected_value_inr: number }>;
  counsellors?: Array<{
    counsellor: string;
    total: number;
    interested: number;
    enrolled: number;
    lost: number;
    pending_followups: number;
  }>;
  stages?: Array<{ stage: string; count: number; expected_value_inr: number }>;
  trends?: Array<{ date_ist: string; count: number }>;
}

/** Compute live CRM analytics cards & breakdowns via PostgreSQL RPC (RLS-enforced, no 1000-row cap). */
export async function getCrmAnalyticsData(): Promise<CrmAnalyticsData> {
  await requireAnyPermission(["crm.reports.view", "crm.leads.view", "reports:read"]);
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("get_crm_analytics_summary");
  if (error) {
    throw new Error(`Failed to load CRM analytics: ${error.message}`);
  }

  const payload = (data ?? {}) as RpcAnalyticsPayload;
  const k = payload.kpis ?? {};
  const totalLeads = Number(k.total_leads ?? 0);
  const enrolledStudents = Number(k.enrolled_students ?? 0);
  const conversionRatePct =
    totalLeads > 0 ? Math.round((enrolledStudents / totalLeads) * 10000) / 100 : 0;

  const stageLookup = new Map<string, { count: number; expectedValueInr: number }>();
  for (const s of payload.stages ?? []) {
    stageLookup.set(s.stage, {
      count: Number(s.count ?? 0),
      expectedValueInr: Number(s.expected_value_inr ?? 0),
    });
  }

  return {
    kpis: {
      totalLeads,
      newLeads: Number(k.new_leads ?? 0),
      todaysFollowUps: Number(k.todays_followups ?? 0),
      overdueFollowUps: Number(k.overdue_followups ?? 0),
      interestedLeads: Number(k.interested_leads ?? 0),
      enrolledStudents,
      lostLeads: Number(k.lost_leads ?? 0),
      conversionRatePct,
    },
    sourceBreakdown: (payload.sources ?? []).map((item) => {
      const count = Number(item.count ?? 0);
      const enrolled = Number(item.enrolled ?? 0);
      return {
        source: item.source,
        count,
        enrolled,
        conversionPct: count > 0 ? Math.round((enrolled / count) * 10000) / 100 : 0,
      };
    }),
    courseDistribution: (payload.courses ?? []).map((item) => ({
      course: item.course,
      count: Number(item.count ?? 0),
      expectedValueInr: Number(item.expected_value_inr ?? 0),
    })),
    counsellorPerformance: (payload.counsellors ?? []).map((c) => {
      const total = Number(c.total ?? 0);
      const enrolled = Number(c.enrolled ?? 0);
      return {
        counsellor: c.counsellor,
        total,
        interested: Number(c.interested ?? 0),
        enrolled,
        lost: Number(c.lost ?? 0),
        pendingFollowUps: Number(c.pending_followups ?? 0),
        conversionPct: total > 0 ? Math.round((enrolled / total) * 10000) / 100 : 0,
      };
    }),
    pipelineDistribution: LEAD_STAGES.map((s) => {
      const entry = stageLookup.get(s.key) ?? { count: 0, expectedValueInr: 0 };
      return {
        stage: s.key,
        label: s.label,
        count: entry.count,
        expectedValueInr: entry.expectedValueInr,
      };
    }),
    dailyTrends: (payload.trends ?? []).map((t) => ({
      dateIst: t.date_ist,
      count: Number(t.count ?? 0),
    })),
  };
}
