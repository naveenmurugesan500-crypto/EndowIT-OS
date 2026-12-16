import "server-only";

import { formatINR } from "@/lib/utils/currency";
import { createClient } from "@/lib/supabase/server";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import type { PermissionCode, RoleSlug } from "@/lib/permissions/matrix";
import {
  normalizeFilterUuid,
  resolveAnalyticsRange,
  type ResolvedAnalyticsRange,
} from "@/modules/analytics/filters";
import {
  getAcademicsAnalyticsData,
  getAnalyticsFilterOptions,
  getCrmAnalyticsData,
  getMarketingAnalyticsData,
  type AnalyticsFilterOptions,
  type AnalyticsRawFilterParams,
} from "@/modules/analytics/queries";

export interface FinanceAnalyticsData {
  range: ResolvedAnalyticsRange;
  filters: AnalyticsFilterOptions;
  selected: { branchId: string; courseId: string; campaignId: string; sourceId: string };
  summary: {
    recognizedRevenueInr: number | null;
    recognizedExpensesInr: number | null;
    netProfitInr: number | null;
    isLedgerBalanced: boolean;
    billedRevenueInr: number | null;
    collectedRevenueInr: number | null;
    outstandingReceivablesInr: number | null;
    operationalExpensesInr: number | null;
    accountsPayableInr: number | null;
    refundsInr: number | null;
    cashBalanceInr: number | null;
    bankBalanceInr: number | null;
  };
  monthlyTrends: Array<{
    month: string;
    recognizedRevenueInr: number;
    recognizedExpensesInr: number;
    netProfitInr: number;
  }>;
  courseRevenue: Array<{
    course: string;
    billedInr: number;
    collectedInr: number;
    outstandingInr: number;
  }>;
  branchRevenue: Array<{
    branch: string;
    recognizedRevenueInr: number;
    recognizedExpensesInr: number;
    netProfitInr: number;
  }>;
  expenseCategories: Array<{ category: string; amountInr: number; count: number }>;
  feeCollectionTrend: Array<{ date: string; collectedInr: number }>;
  receivablesAging: Array<{ bucket: string; amountInr: number; count: number }>;
  payablesAging: Array<{ bucket: string; amountInr: number; count: number }>;
  errorMessage?: string;
}

export async function getFinanceAnalyticsData(
  raw: AnalyticsRawFilterParams
): Promise<FinanceAnalyticsData> {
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

  const emptySummary: FinanceAnalyticsData["summary"] = {
    recognizedRevenueInr: null,
    recognizedExpensesInr: null,
    netProfitInr: null,
    isLedgerBalanced: true,
    billedRevenueInr: null,
    collectedRevenueInr: null,
    outstandingReceivablesInr: null,
    operationalExpensesInr: null,
    accountsPayableInr: null,
    refundsInr: null,
    cashBalanceInr: null,
    bankBalanceInr: null,
  };

  if (!range.isValid) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      monthlyTrends: [],
      courseRevenue: [],
      branchRevenue: [],
      expenseCategories: [],
      feeCollectionTrend: [],
      receivablesAging: [],
      payablesAging: [],
      errorMessage: range.validationError,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_finance_analytics_report", {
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
      monthlyTrends: [],
      courseRevenue: [],
      branchRevenue: [],
      expenseCategories: [],
      feeCollectionTrend: [],
      receivablesAging: [],
      payablesAging: [],
      errorMessage: error.message,
    };
  }

  const report = (data ?? {}) as Partial<FinanceAnalyticsData>;
  return {
    range,
    filters,
    selected,
    summary: report.summary ?? emptySummary,
    monthlyTrends: report.monthlyTrends ?? [],
    courseRevenue: report.courseRevenue ?? [],
    branchRevenue: report.branchRevenue ?? [],
    expenseCategories: report.expenseCategories ?? [],
    feeCollectionTrend: report.feeCollectionTrend ?? [],
    receivablesAging: report.receivablesAging ?? [],
    payablesAging: report.payablesAging ?? [],
  };
}

export interface HrAnalyticsData {
  range: ResolvedAnalyticsRange;
  filters: AnalyticsFilterOptions;
  selected: { branchId: string; courseId: string; campaignId: string; sourceId: string };
  permissions: {
    employees: boolean;
    attendance: boolean;
    leave: boolean;
    payroll: boolean;
    reimbursements: boolean;
    performance: boolean;
  };
  summary: {
    totalEmployees: number | null;
    activeEmployees: number | null;
    probationEmployees: number | null;
    onLeaveEmployees: number | null;
    exitedEmployees: number | null;
    attendanceRecords: number | null;
    presentCount: number | null;
    absentCount: number | null;
    halfDayCount: number | null;
    onLeaveCount: number | null;
    lateCount: number | null;
    avgWorkingHours: number | null;
    overtimeHours: number | null;
    leaveTotal: number | null;
    leavePending: number | null;
    leaveApproved: number | null;
    leaveRejected: number | null;
    leavePaidDays: number | null;
    leaveUnpaidDays: number | null;
    payrollBatchesCount: number | null;
    totalGrossPayrollInr: number | null;
    totalPayrollDeductionsInr: number | null;
    totalNetPayrollInr: number | null;
    advancesIssuedInr: number | null;
    advancesOutstandingInr: number | null;
    reimbursementsClaimedInr: number | null;
    reimbursementsPaidInr: number | null;
    reimbursementsPendingCount: number | null;
    performanceReviewsTotal: number | null;
    performanceAvgRating: number | null;
  };
  byDepartment: Array<{ label: string; count: number; active: number }>;
  byDesignation: Array<{ label: string; count: number }>;
  byBranch: Array<{ label: string; count: number; active: number }>;
  monthlyPayroll: Array<{
    month: string;
    grossInr: number;
    deductionsInr: number;
    netPayInr: number;
    employeeCount: number;
  }>;
  departmentPayroll: Array<{
    department: string;
    grossInr: number;
    netPayInr: number;
    runsCount: number;
  }>;
  performanceByStatus: Array<{ status: string; count: number }>;
  errorMessage?: string;
}

export async function getHrAnalyticsData(
  raw: AnalyticsRawFilterParams
): Promise<HrAnalyticsData> {
  const range = resolveAnalyticsRange(raw);
  const filters = await getAnalyticsFilterOptions();
  const branchId = normalizeFilterUuid(raw.branchId);
  const selected = {
    branchId: branchId ?? "all",
    courseId: "all",
    campaignId: "all",
    sourceId: "all",
  };

  const emptySummary: HrAnalyticsData["summary"] = {
    totalEmployees: null,
    activeEmployees: null,
    probationEmployees: null,
    onLeaveEmployees: null,
    exitedEmployees: null,
    attendanceRecords: null,
    presentCount: null,
    absentCount: null,
    halfDayCount: null,
    onLeaveCount: null,
    lateCount: null,
    avgWorkingHours: null,
    overtimeHours: null,
    leaveTotal: null,
    leavePending: null,
    leaveApproved: null,
    leaveRejected: null,
    leavePaidDays: null,
    leaveUnpaidDays: null,
    payrollBatchesCount: null,
    totalGrossPayrollInr: null,
    totalPayrollDeductionsInr: null,
    totalNetPayrollInr: null,
    advancesIssuedInr: null,
    advancesOutstandingInr: null,
    reimbursementsClaimedInr: null,
    reimbursementsPaidInr: null,
    reimbursementsPendingCount: null,
    performanceReviewsTotal: null,
    performanceAvgRating: null,
  };

  const emptyPerms = {
    employees: false,
    attendance: false,
    leave: false,
    payroll: false,
    reimbursements: false,
    performance: false,
  };

  if (!range.isValid) {
    return {
      range,
      filters,
      selected,
      permissions: emptyPerms,
      summary: emptySummary,
      byDepartment: [],
      byDesignation: [],
      byBranch: [],
      monthlyPayroll: [],
      departmentPayroll: [],
      performanceByStatus: [],
      errorMessage: range.validationError,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_hr_analytics_report", {
    p_start: range.fromDate,
    p_end: range.toDate,
    p_branch_id: branchId,
  });

  if (error) {
    return {
      range,
      filters,
      selected,
      permissions: emptyPerms,
      summary: emptySummary,
      byDepartment: [],
      byDesignation: [],
      byBranch: [],
      monthlyPayroll: [],
      departmentPayroll: [],
      performanceByStatus: [],
      errorMessage: error.message,
    };
  }

  const report = (data ?? {}) as Partial<HrAnalyticsData>;
  return {
    range,
    filters,
    selected,
    permissions: report.permissions ?? emptyPerms,
    summary: report.summary ?? emptySummary,
    byDepartment: report.byDepartment ?? [],
    byDesignation: report.byDesignation ?? [],
    byBranch: report.byBranch ?? [],
    monthlyPayroll: report.monthlyPayroll ?? [],
    departmentPayroll: report.departmentPayroll ?? [],
    performanceByStatus: report.performanceByStatus ?? [],
  };
}

export interface AssetAnalyticsData {
  range: ResolvedAnalyticsRange;
  filters: AnalyticsFilterOptions;
  selected: { branchId: string; courseId: string; campaignId: string; sourceId: string };
  summary: {
    totalAssets: number;
    availableAssets: number;
    assignedAssets: number;
    maintenanceAssets: number;
    retiredAssets: number;
    totalPurchaseValueInr: number;
    maintenanceExpensesInr: number;
    expiring30Count: number;
    expiring60Count: number;
    expiredWarrantyCount: number;
    activeAssignmentsInPeriod: number;
    returnedAssignmentsInPeriod: number;
  };
  byCategory: Array<{ category: string; count: number; purchaseValueInr: number }>;
  byBranch: Array<{
    branch: string;
    count: number;
    assigned: number;
    maintenance: number;
    purchaseValueInr: number;
  }>;
  warrantyAlerts: Array<{
    assetCode: string;
    assetName: string;
    branchName: string;
    warrantyProvider: string;
    expiryDate: string;
    daysRemaining: number;
  }>;
  recentAssignments: Array<{
    assetCode: string;
    assetName: string;
    employeeName: string;
    assignedDate: string;
    returnedDate: string | null;
    status: string;
    issuedCondition: string;
    returnedCondition: string | null;
  }>;
  errorMessage?: string;
}

export async function getAssetAnalyticsData(
  raw: AnalyticsRawFilterParams
): Promise<AssetAnalyticsData> {
  const range = resolveAnalyticsRange(raw);
  const filters = await getAnalyticsFilterOptions();
  const branchId = normalizeFilterUuid(raw.branchId);
  const selected = {
    branchId: branchId ?? "all",
    courseId: "all",
    campaignId: "all",
    sourceId: "all",
  };

  const emptySummary: AssetAnalyticsData["summary"] = {
    totalAssets: 0,
    availableAssets: 0,
    assignedAssets: 0,
    maintenanceAssets: 0,
    retiredAssets: 0,
    totalPurchaseValueInr: 0,
    maintenanceExpensesInr: 0,
    expiring30Count: 0,
    expiring60Count: 0,
    expiredWarrantyCount: 0,
    activeAssignmentsInPeriod: 0,
    returnedAssignmentsInPeriod: 0,
  };

  if (!range.isValid) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      byCategory: [],
      byBranch: [],
      warrantyAlerts: [],
      recentAssignments: [],
      errorMessage: range.validationError,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_asset_analytics_report", {
    p_start: range.fromDate,
    p_end: range.toDate,
    p_branch_id: branchId,
  });

  if (error) {
    return {
      range,
      filters,
      selected,
      summary: emptySummary,
      byCategory: [],
      byBranch: [],
      warrantyAlerts: [],
      recentAssignments: [],
      errorMessage: error.message,
    };
  }

  const report = (data ?? {}) as Partial<AssetAnalyticsData>;
  return {
    range,
    filters,
    selected,
    summary: report.summary ?? emptySummary,
    byCategory: report.byCategory ?? [],
    byBranch: report.byBranch ?? [],
    warrantyAlerts: report.warrantyAlerts ?? [],
    recentAssignments: report.recentAssignments ?? [],
  };
}

export interface ManagementObservation {
  domain: string;
  severity: "info" | "warning" | "positive";
  observation: string;
  recommendation: string;
}

export interface ManagementSummaryData {
  range: ResolvedAnalyticsRange;
  filters: AnalyticsFilterOptions;
  selected: { branchId: string; courseId: string; campaignId: string; sourceId: string };
  verifiedMetrics: {
    crm: {
      available: boolean;
      totalLeads: number | null;
      enrolledAdmissions: number | null;
      conversionRatePct: number | null;
      followupsOverdue: number | null;
    };
    academics: {
      available: boolean;
      activeStudents: number | null;
      newAdmissions: number | null;
      attendancePct: number | null;
      courseCompletionRatePct: number | null;
    };
    finance: {
      available: boolean;
      recognizedRevenueInr: number | null;
      recognizedExpensesInr: number | null;
      netProfitInr: number | null;
      outstandingReceivablesInr: number | null;
      isLedgerBalanced: boolean | null;
    };
    marketing: {
      available: boolean;
      spendInr: number | null;
      cplInr: number | null;
      cpaInr: number | null;
      roas: number | null;
    };
    hr: {
      available: boolean;
      activeEmployees: number | null;
      netPayrollInr: number | null;
      avgPerformanceRating: number | null;
    };
    assets: {
      available: boolean;
      totalAssets: number | null;
      purchaseValueInr: number | null;
      maintenanceExpensesInr: number | null;
      expiring30Count: number | null;
    };
  };
  derivedObservations: ManagementObservation[];
  errorMessage?: string;
}

export async function getManagementSummaryData(
  raw: AnalyticsRawFilterParams,
  user: { roleSlug: RoleSlug; isActive: boolean; permissions: Set<PermissionCode> }
): Promise<ManagementSummaryData> {
  // Default management view to This Month when no preset selected
  const effectiveRaw = { ...raw, preset: raw.preset ?? "this_month" };
  const range = resolveAnalyticsRange(effectiveRaw);
  const filters = await getAnalyticsFilterOptions();
  const branchId = normalizeFilterUuid(effectiveRaw.branchId);
  const courseId = normalizeFilterUuid(effectiveRaw.courseId);
  const selected = {
    branchId: branchId ?? "all",
    courseId: courseId ?? "all",
    campaignId: "all",
    sourceId: "all",
  };

  const canCrm = hasAnyPermission(user, ["analytics.crm.view", "crm.leads.view", "crm.leads.view_all"]);
  const canAcad = hasAnyPermission(user, ["analytics.academics.view", "academics.students.view"]);
  const canFin = hasAnyPermission(user, ["analytics.finance.view", "finance.reports.view"]);
  const canMkt = hasAnyPermission(user, ["analytics.marketing.view", "marketing.analytics.view"]);
  const canHr = hasAnyPermission(user, ["analytics.hr.view", "hr.analytics.view", "hr.employees.view"]);
  const canAssets = hasAnyPermission(user, ["analytics.assets.view", "assets.dashboard.view"]);

  if (!range.isValid) {
    return {
      range,
      filters,
      selected,
      verifiedMetrics: {
        crm: { available: false, totalLeads: null, enrolledAdmissions: null, conversionRatePct: null, followupsOverdue: null },
        academics: { available: false, activeStudents: null, newAdmissions: null, attendancePct: null, courseCompletionRatePct: null },
        finance: { available: false, recognizedRevenueInr: null, recognizedExpensesInr: null, netProfitInr: null, outstandingReceivablesInr: null, isLedgerBalanced: null },
        marketing: { available: false, spendInr: null, cplInr: null, cpaInr: null, roas: null },
        hr: { available: false, activeEmployees: null, netPayrollInr: null, avgPerformanceRating: null },
        assets: { available: false, totalAssets: null, purchaseValueInr: null, maintenanceExpensesInr: null, expiring30Count: null },
      },
      derivedObservations: [],
      errorMessage: range.validationError,
    };
  }

  const [crmRes, acadRes, finRes, mktRes, hrRes, astRes] = await Promise.all([
    canCrm ? getCrmAnalyticsData(effectiveRaw) : Promise.resolve(null),
    canAcad ? getAcademicsAnalyticsData(effectiveRaw) : Promise.resolve(null),
    canFin ? getFinanceAnalyticsData(effectiveRaw) : Promise.resolve(null),
    canMkt ? getMarketingAnalyticsData(effectiveRaw) : Promise.resolve(null),
    canHr ? getHrAnalyticsData(effectiveRaw) : Promise.resolve(null),
    canAssets ? getAssetAnalyticsData(effectiveRaw) : Promise.resolve(null),
  ]);

  const observations: ManagementObservation[] = [];

  if (crmRes && !crmRes.errorMessage) {
    if (crmRes.summary.followupsOverdue > 0) {
      observations.push({
        domain: "CRM Follow-ups",
        severity: "warning",
        observation: `${crmRes.summary.followupsOverdue} scheduled CRM follow-ups are currently overdue.`,
        recommendation: "Review pending queues in Follow-ups and enforce counsellor callback SLAs.",
      });
    }
    if (crmRes.summary.totalLeads > 0 && crmRes.summary.leadToAdmissionRatePct >= 15) {
      observations.push({
        domain: "CRM Conversion",
        severity: "positive",
        observation: `Lead-to-admission rate is ${crmRes.summary.leadToAdmissionRatePct}% across ${crmRes.summary.totalLeads} captured leads.`,
        recommendation: "Replicate top-performing counsellor workflows across branches.",
      });
    }
  }

  if (finRes && !finRes.errorMessage) {
    if ((finRes.summary.outstandingReceivablesInr ?? 0) > 0) {
      observations.push({
        domain: "Accounts Receivable",
        severity: "warning",
        observation: `Open student receivables stand at ${formatINR(Number(finRes.summary.outstandingReceivablesInr))}.`,
        recommendation: "Prioritize 31-90+ day aging buckets via automated fee reminders.",
      });
    }
    if (finRes.summary.netProfitInr !== null) {
      observations.push({
        domain: "Profitability (GL)",
        severity: finRes.summary.netProfitInr >= 0 ? "positive" : "warning",
        observation: `Recognized net profit from posted General Ledger entries is ${formatINR(Number(finRes.summary.netProfitInr))}.`,
        recommendation: "Audit non-tuition expense categories in Finance Analytics before period close.",
      });
    }
  }

  if (astRes && !astRes.errorMessage && astRes.summary.expiring30Count > 0) {
    observations.push({
      domain: "Asset Warranties",
      severity: "warning",
      observation: `${astRes.summary.expiring30Count} active equipment warranties expire within 30 days.`,
      recommendation: "Review warranty renewals in Asset Analytics to avoid unbudgeted repair costs.",
    });
  }

  return {
    range,
    filters,
    selected,
    verifiedMetrics: {
      crm: {
        available: Boolean(crmRes && !crmRes.errorMessage),
        totalLeads: crmRes?.summary.totalLeads ?? null,
        enrolledAdmissions: crmRes?.summary.enrolledAdmissions ?? null,
        conversionRatePct: crmRes?.summary.leadToAdmissionRatePct ?? null,
        followupsOverdue: crmRes?.summary.followupsOverdue ?? null,
      },
      academics: {
        available: Boolean(acadRes && !acadRes.errorMessage),
        activeStudents: acadRes?.summary.activeStudents ?? null,
        newAdmissions: acadRes?.summary.newAdmissions ?? null,
        attendancePct: acadRes?.summary.attendancePct ?? null,
        courseCompletionRatePct: acadRes?.summary.courseCompletionRatePct ?? null,
      },
      finance: {
        available: Boolean(finRes && !finRes.errorMessage),
        recognizedRevenueInr: finRes?.summary.recognizedRevenueInr ?? null,
        recognizedExpensesInr: finRes?.summary.recognizedExpensesInr ?? null,
        netProfitInr: finRes?.summary.netProfitInr ?? null,
        outstandingReceivablesInr: finRes?.summary.outstandingReceivablesInr ?? null,
        isLedgerBalanced: finRes?.summary.isLedgerBalanced ?? null,
      },
      marketing: {
        available: Boolean(mktRes && !mktRes.errorMessage),
        spendInr: mktRes?.summary.totalSpendInr ?? null,
        cplInr: mktRes?.summary.cplInr ?? null,
        cpaInr: mktRes?.summary.cpaInr ?? null,
        roas: mktRes?.summary.roas ?? null,
      },
      hr: {
        available: Boolean(hrRes && !hrRes.errorMessage),
        activeEmployees: hrRes?.summary.activeEmployees ?? null,
        netPayrollInr: hrRes?.summary.totalNetPayrollInr ?? null,
        avgPerformanceRating: hrRes?.summary.performanceAvgRating ?? null,
      },
      assets: {
        available: Boolean(astRes && !astRes.errorMessage),
        totalAssets: astRes?.summary.totalAssets ?? null,
        purchaseValueInr: astRes?.summary.totalPurchaseValueInr ?? null,
        maintenanceExpensesInr: astRes?.summary.maintenanceExpensesInr ?? null,
        expiring30Count: astRes?.summary.expiring30Count ?? null,
      },
    },
    derivedObservations: observations,
  };
}
