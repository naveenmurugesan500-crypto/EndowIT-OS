import "server-only";

import { createClient } from "@/lib/supabase/server";
import { formatINR } from "@/lib/utils/currency";
import { formatISTDate, formatISTDateTime } from "@/lib/utils/date";
import type { ExportColumn } from "@/lib/utils/export";
import {
  normalizeFilterUuid,
  resolveAnalyticsRange,
} from "@/modules/analytics/filters";
import type { AnalyticsRawFilterParams } from "@/modules/analytics/queries";
import { getHrAnalyticsData } from "@/modules/analytics/part2-queries";
import {
  ANALYTICS_REPORT_CATALOG,
  type AnalyticsReportKey,
  type ReportCatalogItem,
} from "@/modules/analytics/report-catalog";
import { LEAD_STAGE_LABELS, type LeadStageKey } from "@/modules/crm/constants";

export { ANALYTICS_REPORT_CATALOG, type AnalyticsReportKey, type ReportCatalogItem };

export interface BuiltReportPayload {
  title: string;
  sheetName: string;
  filtersSummary: string;
  columns: ExportColumn<Record<string, unknown>>[];
  rows: Record<string, unknown>[];
}

export async function generateAnalyticsReportPayload(
  reportKey: AnalyticsReportKey,
  rawFilters: AnalyticsRawFilterParams
): Promise<BuiltReportPayload> {
  const range = resolveAnalyticsRange(rawFilters);
  if (!range.isValid) {
    throw new Error(range.validationError ?? "Invalid report date range");
  }

  const branchId = normalizeFilterUuid(rawFilters.branchId);
  const courseId = normalizeFilterUuid(rawFilters.courseId);
  const campaignId = normalizeFilterUuid(rawFilters.campaignId);
  const sourceId = normalizeFilterUuid(rawFilters.sourceId);

  const supabase = await createClient();
  const filterParts = [`Period: ${range.fromDate} to ${range.toDate} (IST)`];
  if (branchId) filterParts.push(`Branch: ${branchId.slice(0, 8)}`);
  if (courseId) filterParts.push(`Course: ${courseId.slice(0, 8)}`);
  if (campaignId) filterParts.push(`Campaign: ${campaignId.slice(0, 8)}`);
  if (sourceId) filterParts.push(`Source: ${sourceId.slice(0, 8)}`);
  const filtersSummary = filterParts.join(" | ");

  if (reportKey === "lead_performance") {
    let q = supabase
      .from("analytics_lead_funnel_v")
      .select(
        "lead_code, full_name, initial_source_name, initial_campaign_name, course_title, branch_name, counselor_name, stage, priority, created_at"
      )
      .gte("created_at", range.startIso)
      .lte("created_at", range.endIso)
      .order("created_at", { ascending: false })
      .limit(5000);
    if (branchId) q = q.eq("branch_id", branchId);
    if (courseId) q = q.eq("interested_course_id", courseId);
    if (campaignId) q = q.eq("effective_campaign_id", campaignId);
    if (sourceId) q = q.eq("effective_source_id", sourceId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    return {
      title: "Lead Performance Report",
      sheetName: "LeadPerformance",
      filtersSummary,
      columns: [
        { key: "lead_code", header: "Lead Code", width: 14 },
        { key: "full_name", header: "Lead Name", width: 22 },
        { key: "initial_source_name", header: "Initial Source", width: 16 },
        { key: "initial_campaign_name", header: "Initial Campaign", width: 22 },
        { key: "course_title", header: "Course", width: 20 },
        { key: "branch_name", header: "Branch", width: 16 },
        { key: "counselor_name", header: "Counselor", width: 18 },
        { key: "stage_label", header: "Stage", width: 15 },
        { key: "created_ist", header: "Captured (IST)", width: 22 },
      ],
      rows: (data ?? []).map((r) => ({
        lead_code: r.lead_code,
        full_name: r.full_name,
        initial_source_name: r.initial_source_name,
        initial_campaign_name: r.initial_campaign_name,
        course_title: r.course_title ?? "—",
        branch_name: r.branch_name ?? "—",
        counselor_name: r.counselor_name ?? "Unassigned",
        stage_label: LEAD_STAGE_LABELS[r.stage as LeadStageKey] ?? r.stage,
        created_ist: formatISTDateTime(r.created_at),
      })),
    };
  }

  if (reportKey === "counselor_performance") {
    const { data, error } = await supabase.rpc("get_crm_analytics_report", {
      p_start: range.startIso,
      p_end: range.endIso,
      p_branch_id: branchId,
      p_course_id: courseId,
      p_campaign_id: campaignId,
      p_source_id: sourceId,
    });
    if (error) throw new Error(error.message);
    const rows = ((data as { byCounselor?: Array<Record<string, unknown>> })?.byCounselor ?? []).map(
      (c) => ({
        counselor: c.counselor,
        assigned: c.assigned,
        contacted: c.contacted,
        qualified: c.qualified,
        enrolled: c.enrolled,
        conversion_pct: `${c.conversionRatePct ?? 0}%`,
        avg_response_hrs: c.avgResponseHours ?? "N/A",
      })
    );
    return {
      title: "Counselor Performance Report",
      sheetName: "Counselors",
      filtersSummary,
      columns: [
        { key: "counselor", header: "Counselor", width: 24 },
        { key: "assigned", header: "Assigned Leads", width: 14 },
        { key: "contacted", header: "Contacted", width: 14 },
        { key: "qualified", header: "Qualified", width: 14 },
        { key: "enrolled", header: "Enrolled", width: 14 },
        { key: "conversion_pct", header: "Conversion %", width: 14 },
        { key: "avg_response_hrs", header: "Avg Resp (Hrs)", width: 16 },
      ],
      rows,
    };
  }

  if (reportKey === "admissions" || reportKey === "student_enrollment") {
    let q = supabase
      .from("analytics_academics_summary_v")
      .select(
        "student_code, student_name, branch_name, course_title, batch_code, enrollment_status, payment_status, net_fee_inr, enrolled_on, attendance_pct, has_certificate"
      )
      .gte("enrolled_on", range.fromDate)
      .lte("enrolled_on", range.toDate)
      .order("enrolled_on", { ascending: false })
      .limit(5000);
    if (branchId) q = q.eq("branch_id", branchId);
    if (courseId) q = q.eq("course_id", courseId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return {
      title: reportKey === "admissions" ? "Admissions Report" : "Student Enrollment Report",
      sheetName: reportKey === "admissions" ? "Admissions" : "Enrollments",
      filtersSummary,
      columns: [
        { key: "student_code", header: "Student ID", width: 15 },
        { key: "student_name", header: "Student Name", width: 22 },
        { key: "branch_name", header: "Branch", width: 16 },
        { key: "course_title", header: "Course", width: 24 },
        { key: "batch_code", header: "Batch", width: 14 },
        { key: "enrollment_status", header: "Status", width: 12 },
        { key: "payment_status", header: "Payment", width: 14 },
        { key: "net_fee_fmt", header: "Net Fee (INR)", width: 16 },
        { key: "enrolled_on_fmt", header: "Enrolled On", width: 14 },
      ],
      rows: (data ?? []).map((r) => ({
        student_code: r.student_code,
        student_name: r.student_name,
        branch_name: r.branch_name ?? "—",
        course_title: r.course_title,
        batch_code: r.batch_code,
        enrollment_status: r.enrollment_status,
        payment_status: r.payment_status,
        net_fee_fmt: formatINR(Number(r.net_fee_inr ?? 0)),
        enrolled_on_fmt: formatISTDate(r.enrolled_on),
      })),
    };
  }

  if (reportKey === "attendance") {
    let q = supabase
      .from("student_attendance")
      .select("session_date, status, batches!inner(code, name, branch_id, course_id)")
      .gte("session_date", range.fromDate)
      .lte("session_date", range.toDate)
      .limit(5000);
    if (branchId) q = q.eq("batches.branch_id", branchId);
    if (courseId) q = q.eq("batches.course_id", courseId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    const byBatch = new Map<
      string,
      { batch: string; total: number; present: number; absent: number; late: number }
    >();
    for (const row of data ?? []) {
      const bObj = (row.batches as unknown as { code?: string; name?: string }) ?? {};
      const key = bObj.code ?? "Batch";
      const cur = byBatch.get(key) ?? {
        batch: `${bObj.code ?? ""} ${bObj.name ?? ""}`.trim(),
        total: 0,
        present: 0,
        absent: 0,
        late: 0,
      };
      cur.total += 1;
      if (row.status === "present") cur.present += 1;
      if (row.status === "absent") cur.absent += 1;
      if (row.status === "late") cur.late += 1;
      byBatch.set(key, cur);
    }

    return {
      title: "Student Attendance Summary Report",
      sheetName: "StudentAttendance",
      filtersSummary,
      columns: [
        { key: "batch", header: "Batch", width: 28 },
        { key: "total", header: "Total Marks", width: 14 },
        { key: "present", header: "Present", width: 12 },
        { key: "late", header: "Late", width: 12 },
        { key: "absent", header: "Absent", width: 12 },
        { key: "pct", header: "Attendance %", width: 14 },
      ],
      rows: Array.from(byBatch.values()).map((r) => ({
        ...r,
        pct: r.total > 0 ? `${Math.round(((r.present + r.late) * 1000) / r.total) / 10}%` : "0%",
      })),
    };
  }

  if (reportKey === "revenue") {
    let q = supabase
      .from("invoices")
      .select(
        "invoice_number, issue_date, due_date, total_inr, credited_inr, paid_inr, balance_inr, status, students(full_name), branches(name)"
      )
      .not("status", "in", '("draft","void")')
      .gte("issue_date", range.fromDate)
      .lte("issue_date", range.toDate)
      .order("issue_date", { ascending: false })
      .limit(5000);
    if (branchId) q = q.eq("branch_id", branchId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    return {
      title: "Revenue & Billed Invoices Report",
      sheetName: "RevenueInvoices",
      filtersSummary,
      columns: [
        { key: "invoice_number", header: "Invoice #", width: 18 },
        { key: "issue_date_fmt", header: "Issue Date", width: 14 },
        { key: "student_name", header: "Student", width: 22 },
        { key: "branch_name", header: "Branch", width: 16 },
        { key: "status", header: "Status", width: 14 },
        { key: "billed_fmt", header: "Net Billed", width: 16 },
        { key: "paid_fmt", header: "Collected", width: 16 },
        { key: "balance_fmt", header: "Outstanding", width: 16 },
      ],
      rows: (data ?? []).map((r) => ({
        invoice_number: r.invoice_number,
        issue_date_fmt: formatISTDate(r.issue_date),
        student_name: (r.students as { full_name?: string } | null)?.full_name ?? "—",
        branch_name: (r.branches as { name?: string } | null)?.name ?? "—",
        status: r.status,
        billed_fmt: formatINR(Number(r.total_inr ?? 0) - Number(r.credited_inr ?? 0)),
        paid_fmt: formatINR(Number(r.paid_inr ?? 0)),
        balance_fmt: formatINR(Number(r.balance_inr ?? 0)),
      })),
    };
  }

  if (reportKey === "expenses") {
    let q = supabase
      .from("expenses")
      .select("expense_number, expense_date, category, vendor_name, amount_inr, tax_inr, status, branches(name)")
      .in("status", ["approved", "paid"])
      .gte("expense_date", range.fromDate)
      .lte("expense_date", range.toDate)
      .order("expense_date", { ascending: false })
      .limit(5000);
    if (branchId) q = q.eq("branch_id", branchId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    return {
      title: "Expenses Report",
      sheetName: "Expenses",
      filtersSummary,
      columns: [
        { key: "expense_number", header: "Expense #", width: 16 },
        { key: "date_fmt", header: "Date", width: 14 },
        { key: "category", header: "Category", width: 16 },
        { key: "vendor_name", header: "Vendor", width: 22 },
        { key: "branch_name", header: "Branch", width: 16 },
        { key: "status", header: "Status", width: 12 },
        { key: "amount_fmt", header: "Amount (INR)", width: 16 },
      ],
      rows: (data ?? []).map((r) => ({
        expense_number: r.expense_number ?? "—",
        date_fmt: formatISTDate(r.expense_date),
        category: r.category,
        vendor_name: r.vendor_name ?? "—",
        branch_name: (r.branches as { name?: string } | null)?.name ?? "—",
        status: r.status,
        amount_fmt: formatINR(Number(r.amount_inr ?? 0)),
      })),
    };
  }

  if (reportKey === "profit_loss") {
    let q = supabase
      .from("general_ledger_v")
      .select("account_code, account_name, account_type, normal_balance, debit_inr, credit_inr")
      .in("account_type", ["income", "expense"])
      .gte("entry_date", range.fromDate)
      .lte("entry_date", range.toDate);
    if (branchId) q = q.eq("branch_id", branchId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    const accMap = new Map<
      string,
      { code: string; name: string; type: string; debit: number; credit: number }
    >();
    for (const r of data ?? []) {
      const cur = accMap.get(r.account_code) ?? {
        code: r.account_code,
        name: r.account_name,
        type: r.account_type,
        debit: 0,
        credit: 0,
      };
      cur.debit += Number(r.debit_inr ?? 0);
      cur.credit += Number(r.credit_inr ?? 0);
      accMap.set(r.account_code, cur);
    }

    const rows = Array.from(accMap.values())
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((a) => {
        const net = a.type === "income" ? a.credit - a.debit : a.debit - a.credit;
        return {
          account_code: a.code,
          account_name: a.name,
          account_type: a.type.toUpperCase(),
          debit_fmt: formatINR(a.debit),
          credit_fmt: formatINR(a.credit),
          net_fmt: formatINR(net),
        };
      });

    return {
      title: "Profit & Loss Statement (GL Reconciled)",
      sheetName: "ProfitAndLoss",
      filtersSummary,
      columns: [
        { key: "account_code", header: "Account Code", width: 14 },
        { key: "account_name", header: "Account Name", width: 32 },
        { key: "account_type", header: "Class", width: 12 },
        { key: "debit_fmt", header: "Total Debit", width: 16 },
        { key: "credit_fmt", header: "Total Credit", width: 16 },
        { key: "net_fmt", header: "Net Recognized", width: 18 },
      ],
      rows,
    };
  }

  if (reportKey === "fee_collection") {
    let q = supabase
      .from("payments")
      .select("receipt_number, payment_date, method, amount_inr, refunded_inr, status, students(full_name), branches(name)")
      .eq("status", "completed")
      .gte("payment_date", range.startIso)
      .lte("payment_date", range.endIso)
      .order("payment_date", { ascending: false })
      .limit(5000);
    if (branchId) q = q.eq("branch_id", branchId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    return {
      title: "Fee Collection Report",
      sheetName: "FeeCollection",
      filtersSummary,
      columns: [
        { key: "receipt_number", header: "Receipt #", width: 18 },
        { key: "date_ist", header: "Date (IST)", width: 22 },
        { key: "student_name", header: "Student", width: 22 },
        { key: "branch_name", header: "Branch", width: 16 },
        { key: "method", header: "Method", width: 14 },
        { key: "amount_fmt", header: "Collected", width: 16 },
        { key: "refunded_fmt", header: "Refunded", width: 14 },
      ],
      rows: (data ?? []).map((r) => ({
        receipt_number: r.receipt_number,
        date_ist: formatISTDateTime(r.payment_date),
        student_name: (r.students as { full_name?: string } | null)?.full_name ?? "—",
        branch_name: (r.branches as { name?: string } | null)?.name ?? "—",
        method: r.method,
        amount_fmt: formatINR(Number(r.amount_inr ?? 0)),
        refunded_fmt: formatINR(Number(r.refunded_inr ?? 0)),
      })),
    };
  }

  if (reportKey === "marketing_campaigns") {
    const { data, error } = await supabase.rpc("get_marketing_analytics_report", {
      p_start: range.startIso,
      p_end: range.endIso,
      p_branch_id: branchId,
      p_course_id: courseId,
      p_campaign_id: campaignId,
      p_source_id: sourceId,
    });
    if (error) throw new Error(error.message);
    const campaigns = (data as { campaigns?: Array<Record<string, unknown>> })?.campaigns ?? [];
    return {
      title: "Marketing Campaigns & ROAS Report",
      sheetName: "MarketingCampaigns",
      filtersSummary,
      columns: [
        { key: "name", header: "Campaign Name", width: 26 },
        { key: "platform", header: "Platform", width: 14 },
        { key: "spend_fmt", header: "Spend", width: 16 },
        { key: "leads", header: "CRM Leads", width: 12 },
        { key: "crmAdmissions", header: "CRM Adm.", width: 12 },
        { key: "cpl_fmt", header: "CPL", width: 14 },
        { key: "rev_fmt", header: "Verified Rev.", width: 16 },
        { key: "roas_fmt", header: "ROAS", width: 12 },
      ],
      rows: campaigns.map((c) => ({
        name: c.name,
        platform: c.platform,
        spend_fmt: formatINR(Number(c.spendInr ?? 0)),
        leads: c.leads,
        crmAdmissions: c.crmAdmissions,
        cpl_fmt: c.cplInr !== null ? formatINR(Number(c.cplInr)) : "Data Unavailable",
        rev_fmt:
          c.verifiedRevenueInr !== null ? formatINR(Number(c.verifiedRevenueInr)) : "Data Unavailable",
        roas_fmt: c.roas !== null ? `${c.roas}x` : "Data Unavailable",
      })),
    };
  }

  if (reportKey === "hr_attendance") {
    // Non-confidential aggregate staff attendance summary (employee_code + days metrics only)
    const fromMonth = range.fromDate.slice(0, 7);
    const toMonth = range.toDate.slice(0, 7);
    let q = supabase
      .from("hr_monthly_attendance_v")
      .select(
        "employee_code, month_year, present_days, half_days, absent_days, leave_days, late_days, total_working_minutes, total_overtime_minutes"
      )
      .gte("month_year", fromMonth)
      .lte("month_year", toMonth)
      .order("month_year", { ascending: false })
      .limit(5000);
    if (branchId) q = q.eq("branch_id", branchId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);

    return {
      title: "HR Attendance Summary Report (Aggregated)",
      sheetName: "HRAttendance",
      filtersSummary,
      columns: [
        { key: "employee_code", header: "Emp Code", width: 14 },
        { key: "month_year", header: "Month", width: 12 },
        { key: "present_days", header: "Present", width: 10 },
        { key: "half_days", header: "Half Day", width: 10 },
        { key: "absent_days", header: "Absent", width: 10 },
        { key: "leave_days", header: "On Leave", width: 10 },
        { key: "late_days", header: "Late Marks", width: 12 },
        { key: "hours_fmt", header: "Work Hours", width: 12 },
      ],
      rows: (data ?? []).map((r) => ({
        employee_code: r.employee_code,
        month_year: r.month_year,
        present_days: r.present_days,
        half_days: r.half_days,
        absent_days: r.absent_days,
        leave_days: r.leave_days,
        late_days: r.late_days,
        hours_fmt: Math.round((Number(r.total_working_minutes ?? 0) / 60) * 10) / 10,
      })),
    };
  }

  if (reportKey === "payroll_summary") {
    // Aggregated payroll batch & department summary only (never exports bank/PAN/Aadhaar/salary per individual)
    const hrData = await getHrAnalyticsData(rawFilters);
    if (hrData.errorMessage) throw new Error(hrData.errorMessage);
    return {
      title: "HR Payroll Department Summary Report",
      sheetName: "PayrollSummary",
      filtersSummary,
      columns: [
        { key: "department", header: "Department", width: 26 },
        { key: "runsCount", header: "Payslip Runs", width: 14 },
        { key: "gross_fmt", header: "Gross Payroll", width: 18 },
        { key: "net_fmt", header: "Net Payable", width: 18 },
      ],
      rows: hrData.departmentPayroll.map((d) => ({
        department: d.department,
        runsCount: d.runsCount,
        gross_fmt: formatINR(d.grossInr),
        net_fmt: formatINR(d.netPayInr),
      })),
    };
  }

  // asset_register
  let aq = supabase
    .from("assets")
    .select(
      "asset_code, asset_tag, asset_name, name, status, condition, purchase_cost_inr, warranty_end_date, warranty_expiry, asset_categories(name), branches(name)"
    )
    .eq("is_archived", false)
    .order("created_at", { ascending: false })
    .limit(5000);
  if (branchId) aq = aq.eq("branch_id", branchId);
  const { data: assetsData, error: assetErr } = await aq;
  if (assetErr) throw new Error(assetErr.message);

  return {
    title: "Asset & Equipment Register Report",
    sheetName: "AssetRegister",
    filtersSummary,
    columns: [
      { key: "code", header: "Asset Code", width: 16 },
      { key: "asset_name", header: "Asset Name", width: 26 },
      { key: "category", header: "Category", width: 18 },
      { key: "branch", header: "Branch", width: 16 },
      { key: "status", header: "Status", width: 14 },
      { key: "condition", header: "Condition", width: 14 },
      { key: "cost_fmt", header: "Purchase Cost", width: 16 },
      { key: "warranty_fmt", header: "Warranty End", width: 14 },
    ],
    rows: (assetsData ?? []).map((a) => ({
      code: a.asset_code ?? a.asset_tag,
      asset_name: a.asset_name ?? a.name,
      category: (a.asset_categories as { name?: string } | null)?.name ?? "—",
      branch: (a.branches as { name?: string } | null)?.name ?? "—",
      status: a.status,
      condition: a.condition,
      cost_fmt: formatINR(Number(a.purchase_cost_inr ?? 0)),
      warranty_fmt: formatISTDate(a.warranty_end_date ?? a.warranty_expiry),
    })),
  };
}
