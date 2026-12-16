import "server-only";

import { createClient } from "@/lib/supabase/server";
import { LEAD_STAGES, LEAD_STAGE_LABELS } from "@/modules/crm/constants";
import {
  buildKpiComparison,
  normalizeFilterUuid,
  resolveAnalyticsRange,
  type KpiComparison,
  type ResolvedAnalyticsRange,
} from "@/modules/analytics/filters";

export interface AnalyticsRawFilterParams {
  preset?: string;
  from?: string;
  to?: string;
  branchId?: string;
  courseId?: string;
  campaignId?: string;
  sourceId?: string;
}

export interface AnalyticsFilterOptions {
  branches: Array<{ id: string; name: string }>;
  courses: Array<{ id: string; title: string }>;
  campaigns: Array<{ id: string; name: string; platform: string }>;
  sources: Array<{ id: string; name: string; slug: string }>;
}

export interface OverviewDashboardData {
  range: ResolvedAnalyticsRange;
  filters: AnalyticsFilterOptions;
  selected: {
    branchId: string;
    courseId: string;
    campaignId: string;
    sourceId: string;
  };
  permissions: {
    crm: boolean;
    academics: boolean;
    finance: boolean;
    hr: boolean;
    marketing: boolean;
  };
  kpis: {
    totalLeads: KpiComparison;
    newLeads: KpiComparison;
    contactedLeads: KpiComparison;
    qualifiedLeads: KpiComparison;
    totalAdmissions: KpiComparison;
    activeStudents: KpiComparison;
    totalRevenueInr: KpiComparison;
    outstandingFeesInr: KpiComparison;
    totalExpensesInr: KpiComparison;
    netProfitInr: KpiComparison;
    totalEmployees: KpiComparison;
    marketingSpendInr: KpiComparison;
  };
  trendSeries: Array<{ date: string; leads: number; admissions: number }>;
  sourceSnapshot: Array<{ label: string; count: number; enrolled: number }>;
  errorMessage?: string;
}

export async function getAnalyticsFilterOptions(): Promise<AnalyticsFilterOptions> {
  const supabase = await createClient();
  const [brRes, coRes, caRes, srcRes] = await Promise.all([
    supabase.from("branches").select("id, name").eq("is_active", true).order("name"),
    supabase.from("courses").select("id, title").eq("is_active", true).order("title"),
    supabase
      .from("campaigns")
      .select("id, name, platform")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("lead_sources").select("id, name, slug").eq("is_active", true).order("name"),
  ]);

  return {
    branches: (brRes.data ?? []) as Array<{ id: string; name: string }>,
    courses: (coRes.data ?? []) as Array<{ id: string; title: string }>,
    campaigns: (caRes.data ?? []) as Array<{ id: string; name: string; platform: string }>,
    sources: (srcRes.data ?? []) as Array<{ id: string; name: string; slug: string }>,
  };
}

export async function getAnalyticsOverviewData(
  raw: AnalyticsRawFilterParams
): Promise<OverviewDashboardData> {
  const range = resolveAnalyticsRange(raw);
  const filters = await getAnalyticsFilterOptions();
  const branchId = normalizeFilterUuid(raw.branchId);
  const courseId = normalizeFilterUuid(raw.courseId);
  const campaignId = normalizeFilterUuid(raw.campaignId);
  const sourceId = normalizeFilterUuid(raw.sourceId);

  const selected = {
    branchId: branchId ?? "all",
    courseId: courseId ?? "all",
    campaignId: campaignId ?? "all",
    sourceId: sourceId ?? "all",
  };

  const emptyKpi = (): KpiComparison => ({
    current: null,
    previous: null,
    delta: null,
    pctChange: null,
    trend: "unavailable",
  });

  if (!range.isValid) {
    return {
      range,
      filters,
      selected,
      permissions: { crm: false, academics: false, finance: false, hr: false, marketing: false },
      kpis: {
        totalLeads: emptyKpi(),
        newLeads: emptyKpi(),
        contactedLeads: emptyKpi(),
        qualifiedLeads: emptyKpi(),
        totalAdmissions: emptyKpi(),
        activeStudents: emptyKpi(),
        totalRevenueInr: emptyKpi(),
        outstandingFeesInr: emptyKpi(),
        totalExpensesInr: emptyKpi(),
        netProfitInr: emptyKpi(),
        totalEmployees: emptyKpi(),
        marketingSpendInr: emptyKpi(),
      },
      trendSeries: [],
      sourceSnapshot: [],
      errorMessage: range.validationError,
    };
  }

  const supabase = await createClient();
  const [{ data, error }, { data: crmSnap }] = await Promise.all([
    supabase.rpc("get_analytics_overview_summary", {
      p_start: range.startIso,
      p_end: range.endIso,
      p_prev_start: range.prevStartIso,
      p_prev_end: range.prevEndIso,
      p_branch_id: branchId,
      p_course_id: courseId,
      p_campaign_id: campaignId,
      p_source_id: sourceId,
    }),
    supabase
      .rpc("get_crm_analytics_report", {
        p_start: range.startIso,
        p_end: range.endIso,
        p_branch_id: branchId,
        p_course_id: courseId,
        p_campaign_id: campaignId,
        p_source_id: sourceId,
      })
      .then((res) => res),
  ]);

  if (error) {
    return {
      range,
      filters,
      selected,
      permissions: { crm: false, academics: false, finance: false, hr: false, marketing: false },
      kpis: {
        totalLeads: emptyKpi(),
        newLeads: emptyKpi(),
        contactedLeads: emptyKpi(),
        qualifiedLeads: emptyKpi(),
        totalAdmissions: emptyKpi(),
        activeStudents: emptyKpi(),
        totalRevenueInr: emptyKpi(),
        outstandingFeesInr: emptyKpi(),
        totalExpensesInr: emptyKpi(),
        netProfitInr: emptyKpi(),
        totalEmployees: emptyKpi(),
        marketingSpendInr: emptyKpi(),
      },
      trendSeries: [],
      sourceSnapshot: [],
      errorMessage: error.message,
    };
  }

  const payload = (data ?? {}) as {
    permissions: OverviewDashboardData["permissions"];
    current: Record<string, number | null>;
    previous: Record<string, number | null>;
  };

  const curr = payload.current ?? {};
  const prev = payload.previous ?? {};
  const crmData = (crmSnap ?? {}) as {
    dailyTrend?: Array<{ date: string; leads: number; admissions: number }>;
    bySource?: Array<{ label: string; count: number; enrolled: number }>;
  };

  return {
    range,
    filters,
    selected,
    permissions: payload.permissions ?? {
      crm: false,
      academics: false,
      finance: false,
      hr: false,
      marketing: false,
    },
    kpis: {
      totalLeads: buildKpiComparison(curr.totalLeads, prev.totalLeads),
      newLeads: buildKpiComparison(curr.newLeads, prev.newLeads),
      contactedLeads: buildKpiComparison(curr.contactedLeads, prev.contactedLeads),
      qualifiedLeads: buildKpiComparison(curr.qualifiedLeads, prev.qualifiedLeads),
      totalAdmissions: buildKpiComparison(curr.totalAdmissions, prev.totalAdmissions),
      activeStudents: buildKpiComparison(curr.activeStudents, prev.activeStudents),
      totalRevenueInr: buildKpiComparison(curr.totalRevenueInr, prev.totalRevenueInr),
      outstandingFeesInr: buildKpiComparison(curr.outstandingFeesInr, prev.outstandingFeesInr),
      totalExpensesInr: buildKpiComparison(curr.totalExpensesInr, prev.totalExpensesInr),
      netProfitInr: buildKpiComparison(curr.netProfitInr, prev.netProfitInr),
      totalEmployees: buildKpiComparison(curr.totalEmployees, prev.totalEmployees),
      marketingSpendInr: buildKpiComparison(curr.marketingSpendInr, prev.marketingSpendInr),
    },
    trendSeries: crmData.dailyTrend ?? [],
    sourceSnapshot: crmData.bySource ?? [],
  };
}

export interface CrmAnalyticsData {
  range: ResolvedAnalyticsRange;
  filters: AnalyticsFilterOptions;
  selected: { branchId: string; courseId: string; campaignId: string; sourceId: string };
  summary: {
    totalLeads: number;
    qualifiedLeads: number;
    enrolledAdmissions: number;
    lostLeads: number;
    leadConversionRatePct: number;
    leadToAdmissionRatePct: number;
    avgResponseHours: number | null;
    avgConversionDays: number | null;
    followupsTotal: number;
    followupsCompleted: number;
    followupsPending: number;
    followupsOverdue: number;
    followupCompletionRatePct: number;
  };
  funnelStages: Array<{ stageKey: string; label: string; count: number }>;
  bySource: Array<{ label: string; count: number; enrolled: number }>;
  byCampaign: Array<{ label: string; count: number; enrolled: number }>;
  byCourse: Array<{ label: string; count: number; enrolled: number }>;
  byBranch: Array<{ label: string; count: number; enrolled: number }>;
  byCounselor: Array<{
    counselor: string;
    assigned: number;
    contacted: number;
    qualified: number;
    enrolled: number;
    conversionRatePct: number;
    avgResponseHours: number | null;
  }>;
  lostReasons: Array<{ reason: string; count: number }>;
  dailyTrend: Array<{ date: string; leads: number; admissions: number }>;
  errorMessage?: string;
}

export async function getCrmAnalyticsData(
  raw: AnalyticsRawFilterParams
): Promise<CrmAnalyticsData> {
  const range = resolveAnalyticsRange(raw);
  const filters = await getAnalyticsFilterOptions();
  const branchId = normalizeFilterUuid(raw.branchId);
  const courseId = normalizeFilterUuid(raw.courseId);
  const campaignId = normalizeFilterUuid(raw.campaignId);
  const sourceId = normalizeFilterUuid(raw.sourceId);

  const emptySummary: CrmAnalyticsData["summary"] = {
    totalLeads: 0,
    qualifiedLeads: 0,
    enrolledAdmissions: 0,
    lostLeads: 0,
    leadConversionRatePct: 0,
    leadToAdmissionRatePct: 0,
    avgResponseHours: null,
    avgConversionDays: null,
    followupsTotal: 0,
    followupsCompleted: 0,
    followupsPending: 0,
    followupsOverdue: 0,
    followupCompletionRatePct: 0,
  };

  const selected = {
    branchId: branchId ?? "all",
    courseId: courseId ?? "all",
    campaignId: campaignId ?? "all",
    sourceId: sourceId ?? "all",
  };

  if (!range.isValid) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      funnelStages: [],
      bySource: [],
      byCampaign: [],
      byCourse: [],
      byBranch: [],
      byCounselor: [],
      lostReasons: [],
      dailyTrend: [],
      errorMessage: range.validationError,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_crm_analytics_report", {
    p_start: range.startIso,
    p_end: range.endIso,
    p_branch_id: branchId,
    p_course_id: courseId,
    p_campaign_id: campaignId,
    p_source_id: sourceId,
  });

  if (error) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      funnelStages: [],
      bySource: [],
      byCampaign: [],
      byCourse: [],
      byBranch: [],
      byCounselor: [],
      lostReasons: [],
      dailyTrend: [],
      errorMessage: error.message,
    };
  }

  const report = (data ?? {}) as {
    summary?: CrmAnalyticsData["summary"];
    byStage?: Array<{ stage: string; count: number }>;
    bySource?: CrmAnalyticsData["bySource"];
    byCampaign?: CrmAnalyticsData["byCampaign"];
    byCourse?: CrmAnalyticsData["byCourse"];
    byBranch?: CrmAnalyticsData["byBranch"];
    byCounselor?: CrmAnalyticsData["byCounselor"];
    lostReasons?: CrmAnalyticsData["lostReasons"];
    dailyTrend?: CrmAnalyticsData["dailyTrend"];
  };

  const stageCounts = new Map(
    (report.byStage ?? []).map((s) => [s.stage, Number(s.count ?? 0)])
  );

  // Build ordered funnel stages matching LEAD_STAGES
  const funnelStages = LEAD_STAGES.map((st) => ({
    stageKey: st.key,
    label: LEAD_STAGE_LABELS[st.key],
    count: stageCounts.get(st.key) ?? 0,
  }));

  return {
    range,
    filters,
    selected,
    summary: report.summary ?? emptySummary,
    funnelStages,
    bySource: report.bySource ?? [],
    byCampaign: report.byCampaign ?? [],
    byCourse: report.byCourse ?? [],
    byBranch: report.byBranch ?? [],
    byCounselor: report.byCounselor ?? [],
    lostReasons: report.lostReasons ?? [],
    dailyTrend: report.dailyTrend ?? [],
  };
}

export interface AcademicsAnalyticsData {
  range: ResolvedAnalyticsRange;
  filters: AnalyticsFilterOptions;
  selected: { branchId: string; courseId: string; campaignId: string; sourceId: string };
  summary: {
    totalStudents: number;
    newAdmissions: number;
    activeStudents: number;
    completedStudents: number;
    droppedStudents: number;
    attendanceTotalMarked: number;
    attendancePct: number | null;
    assessmentGradedCount: number;
    assessmentAvgPct: number | null;
    assessmentPassRatePct: number | null;
    courseCompletionRatePct: number;
    certificatesIssued: number;
  };
  byCourse: Array<{ course: string; students: number; active: number; completed: number }>;
  batchOccupancy: Array<{
    batchCode: string;
    batchName: string;
    courseTitle: string;
    branchName: string;
    status: string;
    activeEnrolled: number;
    capacity: number;
    occupancyPct: number;
  }>;
  enrollmentTrends: Array<{ date: string; enrollments: number }>;
  errorMessage?: string;
}

export async function getAcademicsAnalyticsData(
  raw: AnalyticsRawFilterParams
): Promise<AcademicsAnalyticsData> {
  const range = resolveAnalyticsRange(raw);
  const filters = await getAnalyticsFilterOptions();
  const branchId = normalizeFilterUuid(raw.branchId);
  const courseId = normalizeFilterUuid(raw.courseId);

  const selected = {
    branchId: branchId ?? "all",
    courseId: courseId ?? "all",
    campaignId: "all",
    sourceId: "all",
  };

  const emptySummary: AcademicsAnalyticsData["summary"] = {
    totalStudents: 0,
    newAdmissions: 0,
    activeStudents: 0,
    completedStudents: 0,
    droppedStudents: 0,
    attendanceTotalMarked: 0,
    attendancePct: null,
    assessmentGradedCount: 0,
    assessmentAvgPct: null,
    assessmentPassRatePct: null,
    courseCompletionRatePct: 0,
    certificatesIssued: 0,
  };

  if (!range.isValid) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      byCourse: [],
      batchOccupancy: [],
      enrollmentTrends: [],
      errorMessage: range.validationError,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_academics_analytics_report", {
    p_start: range.fromDate,
    p_end: range.toDate,
    p_branch_id: branchId,
    p_course_id: courseId,
  });

  if (error) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      byCourse: [],
      batchOccupancy: [],
      enrollmentTrends: [],
      errorMessage: error.message,
    };
  }

  const report = (data ?? {}) as {
    summary?: AcademicsAnalyticsData["summary"];
    byCourse?: AcademicsAnalyticsData["byCourse"];
    batchOccupancy?: AcademicsAnalyticsData["batchOccupancy"];
    enrollmentTrends?: AcademicsAnalyticsData["enrollmentTrends"];
  };

  return {
    range,
    filters,
    selected,
    summary: report.summary ?? emptySummary,
    byCourse: report.byCourse ?? [],
    batchOccupancy: report.batchOccupancy ?? [],
    enrollmentTrends: report.enrollmentTrends ?? [],
  };
}

export interface MarketingAnalyticsData {
  range: ResolvedAnalyticsRange;
  filters: AnalyticsFilterOptions;
  selected: { branchId: string; courseId: string; campaignId: string; sourceId: string };
  summary: {
    totalSpendInr: number;
    leadsGenerated: number;
    crmConfirmedAdmissions: number;
    platformReportedConversions: number;
    financeVerifiedRevenueInr: number | null;
    cplInr: number | null;
    cpaInr: number | null;
    conversionRatePct: number;
    roas: number | null;
  };
  byPlatform: Array<{
    platform: string;
    campaigns: number;
    spendInr: number;
    impressions: number;
    clicks: number;
    platformReportedConversions: number;
    leads: number;
    crmAdmissions: number;
    cplInr: number | null;
    cpaInr: number | null;
    conversionRatePct: number;
  }>;
  campaigns: Array<{
    id: string;
    name: string;
    platform: string;
    metricSource: string;
    spendInr: number;
    impressions: number;
    clicks: number;
    platformConversions: number;
    leads: number;
    crmAdmissions: number;
    cplInr: number | null;
    cpaInr: number | null;
    conversionRatePct: number;
    verifiedRevenueInr: number | null;
    roas: number | null;
  }>;
  attribution: Array<{
    initialSource: string;
    initialCampaign: string;
    utmSource: string;
    utmMedium: string;
    utmCampaign: string;
    landingPage: string;
    referrer: string;
    leads: number;
    crmAdmissions: number;
  }>;
  dailyTrend: Array<{
    date: string;
    spendInr: number;
    leads: number;
    admissions: number;
  }>;
  errorMessage?: string;
}

export async function getMarketingAnalyticsData(
  raw: AnalyticsRawFilterParams
): Promise<MarketingAnalyticsData> {
  const range = resolveAnalyticsRange(raw);
  const filters = await getAnalyticsFilterOptions();
  const branchId = normalizeFilterUuid(raw.branchId);
  const courseId = normalizeFilterUuid(raw.courseId);
  const campaignId = normalizeFilterUuid(raw.campaignId);
  const sourceId = normalizeFilterUuid(raw.sourceId);

  const selected = {
    branchId: branchId ?? "all",
    courseId: courseId ?? "all",
    campaignId: campaignId ?? "all",
    sourceId: sourceId ?? "all",
  };

  const emptySummary: MarketingAnalyticsData["summary"] = {
    totalSpendInr: 0,
    leadsGenerated: 0,
    crmConfirmedAdmissions: 0,
    platformReportedConversions: 0,
    financeVerifiedRevenueInr: null,
    cplInr: null,
    cpaInr: null,
    conversionRatePct: 0,
    roas: null,
  };

  if (!range.isValid) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      byPlatform: [],
      campaigns: [],
      attribution: [],
      dailyTrend: [],
      errorMessage: range.validationError,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_marketing_analytics_report", {
    p_start: range.startIso,
    p_end: range.endIso,
    p_branch_id: branchId,
    p_course_id: courseId,
    p_campaign_id: campaignId,
    p_source_id: sourceId,
  });

  if (error) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      byPlatform: [],
      campaigns: [],
      attribution: [],
      dailyTrend: [],
      errorMessage: error.message,
    };
  }

  const report = (data ?? {}) as Partial<MarketingAnalyticsData>;
  return {
    range,
    filters,
    selected,
    summary: report.summary ?? emptySummary,
    byPlatform: report.byPlatform ?? [],
    campaigns: report.campaigns ?? [],
    attribution: report.attribution ?? [],
    dailyTrend: report.dailyTrend ?? [],
  };
}
