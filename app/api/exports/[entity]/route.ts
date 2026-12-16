import { NextRequest, NextResponse } from "next/server";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { formatISTDateTime } from "@/lib/utils/date";
import { AppError } from "@/lib/utils/errors";
import { generateCSV, generateXLSX, type ExportColumn } from "@/lib/utils/export";
import { listAuditLogs, listUsers } from "@/modules/users/queries";
import { listLeads } from "@/modules/crm/leads/queries";
import { listCampaignMetrics } from "@/modules/crm/campaigns/queries";
import { listStudents } from "@/modules/academics/students/queries";
import { LEAD_STAGE_LABELS, type LeadStageKey } from "@/modules/crm/constants";
import { listGeneralLedger } from "@/modules/finance/journals/queries";
import { listAccountsReceivableAging } from "@/modules/finance/payments/queries";
import {
  getFinancialStatements,
  listGstBranchSummaries,
} from "@/modules/finance/reports/queries";
import { listEmployees } from "@/modules/hr/employees/queries";
import { listAttendanceData } from "@/modules/hr/attendance/queries";
import { listPayrollData } from "@/modules/hr/payroll/queries";
import { listAssetsRegister, listWarrantyAlertsData } from "@/modules/assets/queries";
import {
  listMarketingAttributionExportRows,
  listMarketingCampaignsAndAnalytics,
} from "@/modules/marketing/queries";

async function collectAllPages<T>(
  fetchPage: (page: number, pageSize: number) => Promise<{ rows: T[]; totalCount: number }>,
  maxRows = 5000
): Promise<T[]> {
  const pageSize = 500;
  const collected: T[] = [];
  let page = 1;

  while (collected.length < maxRows) {
    const { rows, totalCount } = await fetchPage(page, pageSize);
    collected.push(...rows);
    if (rows.length < pageSize || collected.length >= totalCount) {
      break;
    }
    page++;
  }

  return collected.slice(0, maxRows);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ entity: string }> }
) {
  try {
    const { entity } = await context.params;
    const formatParam = request.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
    const search = request.nextUrl.searchParams.get("search") ?? "";

    if (entity === "users") {
      const actor = await requirePermission("users:read");
      const rows = await collectAllPages((page, pageSize) =>
        listUsers({
          page,
          pageSize,
          search,
          roleId: request.nextUrl.searchParams.get("roleId") ?? "all",
          status:
            (request.nextUrl.searchParams.get("status") as "all" | "active" | "inactive") ?? "all",
        })
      );

      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "full_name", header: "Full Name", width: 24 },
        { key: "email", header: "Email", width: 28 },
        { key: "phone", header: "Phone", width: 16 },
        { key: "role_name", header: "Role", width: 20 },
        { key: "status_text", header: "Status", width: 12 },
        { key: "created_ist", header: "Created (IST)", width: 24 },
      ];

      const exportRows = rows.map((row) => ({
        full_name: row.full_name,
        email: row.email,
        phone: row.phone ?? "",
        role_name: row.role_name,
        status_text: row.is_active ? "Active" : "Inactive",
        created_ist: formatISTDateTime(row.created_at),
      }));

      await writeAuditLog({
        actorId: actor.id,
        module: "users",
        action: `export_${formatParam}`,
        entityType: "profile",
        newData: { count: exportRows.length },
      });

      return buildFileResponse("endowit-staff-users", formatParam, "Staff Users", columns, exportRows);
    }

    if (entity === "audit-logs") {
      const actor = await requirePermission("audit:read");
      const moduleFilter = request.nextUrl.searchParams.get("module") ?? "all";
      const rows = await collectAllPages((page, pageSize) =>
        listAuditLogs({
          page,
          pageSize,
          search,
          module: moduleFilter,
        })
      );

      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "created_ist", header: "Timestamp (IST)", width: 24 },
        { key: "actor_name", header: "Actor", width: 22 },
        { key: "module", header: "Module", width: 14 },
        { key: "action", header: "Action", width: 18 },
        { key: "entity_type", header: "Entity", width: 16 },
        { key: "entity_id", header: "Entity ID", width: 38 },
        { key: "ip_address", header: "IP Address", width: 18 },
      ];

      const exportRows = rows.map((row) => ({
        created_ist: formatISTDateTime(row.created_at),
        actor_name: row.actor_name ?? "System",
        module: row.module,
        action: row.action,
        entity_type: row.entity_type,
        entity_id: row.entity_id ?? "",
        ip_address: row.ip_address ?? "",
      }));

      await writeAuditLog({
        actorId: actor.id,
        module: "audit",
        action: `export_${formatParam}`,
        entityType: "audit_log",
        newData: { count: exportRows.length },
      });

      return buildFileResponse("endowit-audit-logs", formatParam, "Audit Logs", columns, exportRows);
    }

    if (entity === "leads") {
      const actor = await requireAnyPermission(["crm.leads.view", "crm.leads.view_all", "crm:export", "crm:read"]);
      const rows = await collectAllPages((page, pageSize) =>
        listLeads({
          page,
          pageSize,
          search,
          stage: request.nextUrl.searchParams.get("stage") ?? "all",
          priority: request.nextUrl.searchParams.get("priority") ?? "all",
          source: request.nextUrl.searchParams.get("source") ?? "all",
          assignedTo: request.nextUrl.searchParams.get("assignedTo") ?? "all",
          courseId: request.nextUrl.searchParams.get("courseId") ?? "all",
          archived: request.nextUrl.searchParams.get("archived") === "archived" ? "archived" : "active",
        })
      );

      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "lead_code", header: "Lead ID", width: 16 },
        { key: "full_name", header: "Full Name", width: 24 },
        { key: "phone", header: "Phone", width: 16 },
        { key: "email", header: "Email", width: 26 },
        { key: "city", header: "City", width: 16 },
        { key: "course_title", header: "Course", width: 24 },
        { key: "source_label", header: "Source", width: 16 },
        { key: "campaign_name", header: "Original Campaign", width: 22 },
        { key: "adset_name", header: "Ad Set", width: 18 },
        { key: "ad_name", header: "Ad Name", width: 18 },
        { key: "counsellor", header: "Counsellor", width: 20 },
        { key: "stage_label", header: "Stage", width: 16 },
        { key: "priority", header: "Priority", width: 12 },
        { key: "created_ist", header: "Created (IST)", width: 24 },
      ];

      const exportRows = rows.map((row) => ({
        lead_code: row.lead_code,
        full_name: row.full_name,
        phone: row.phone_normalized ?? row.phone,
        email: row.email ?? "",
        city: row.city ?? "",
        course_title: row.course_title ?? "",
        source_label: row.source_name ?? row.source,
        campaign_name: row.initial_campaign_name ?? row.campaign_name ?? "",
        adset_name: row.adset_name ?? "",
        ad_name: row.ad_name ?? "",
        counsellor: row.assigned_to_name ?? "Unassigned",
        stage_label: LEAD_STAGE_LABELS[row.stage as LeadStageKey] ?? row.stage,
        priority: row.priority,
        created_ist: formatISTDateTime(row.created_at),
      }));

      await writeAuditLog({
        actorId: actor.id,
        module: "crm",
        action: `export_${formatParam}`,
        entityType: "lead",
        newData: { count: exportRows.length },
      });

      return buildFileResponse("endowit-leads", formatParam, "CRM Leads", columns, exportRows);
    }

    if (entity === "campaigns") {
      const actor = await requireAnyPermission(["crm.campaigns.view", "crm:export", "crm:read"]);
      const rows = await collectAllPages((page, pageSize) =>
        listCampaignMetrics({
          page,
          pageSize,
          search,
          platform: request.nextUrl.searchParams.get("platform") ?? "all",
          status: request.nextUrl.searchParams.get("status") ?? "all",
        })
      );

      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "name", header: "Campaign Name", width: 26 },
        { key: "platform", header: "Platform", width: 16 },
        { key: "external_campaign_id", header: "Campaign ID", width: 20 },
        { key: "adset_name", header: "Ad Set", width: 18 },
        { key: "ad_name", header: "Ad Name", width: 18 },
        { key: "budget_inr", header: "Budget (INR)", width: 16 },
        { key: "spend_inr", header: "Spend (INR)", width: 16 },
        { key: "leads_generated", header: "Leads", width: 12 },
        { key: "admissions_count", header: "Admissions", width: 14 },
        { key: "cost_per_lead_inr", header: "CPL (INR)", width: 14 },
        { key: "cost_per_admission_inr", header: "CPA (INR)", width: 14 },
        { key: "conversion_rate_pct", header: "Conversion %", width: 14 },
        { key: "status", header: "Status", width: 14 },
      ];

      const exportRows = rows.map((r) => ({
        name: r.name,
        platform: r.platform,
        external_campaign_id: r.external_campaign_id ?? "",
        adset_name: r.adset_name ?? "",
        ad_name: r.ad_name ?? "",
        budget_inr: r.budget_inr,
        spend_inr: r.spend_inr,
        leads_generated: r.leads_generated,
        admissions_count: r.admissions_count,
        cost_per_lead_inr: r.cost_per_lead_inr,
        cost_per_admission_inr: r.cost_per_admission_inr,
        conversion_rate_pct: r.conversion_rate_pct,
        status: r.status,
      }));

      await writeAuditLog({
        actorId: actor.id,
        module: "crm",
        action: `export_${formatParam}`,
        entityType: "campaign",
        newData: { count: exportRows.length },
      });

      return buildFileResponse("endowit-campaigns", formatParam, "Campaigns", columns, exportRows);
    }

    if (entity === "students") {
      const actor = await requireAnyPermission([
        "academics.students.view",
        "students:read",
        "students:export",
      ]);
      const rows = await collectAllPages((page, pageSize) =>
        listStudents({
          page,
          pageSize,
          search,
          status: request.nextUrl.searchParams.get("status") ?? "all",
          branchId: request.nextUrl.searchParams.get("branchId") ?? "all",
        })
      );

      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "student_code", header: "Student ID", width: 16 },
        { key: "full_name", header: "Full Name", width: 24 },
        { key: "phone", header: "Phone", width: 16 },
        { key: "email", header: "Email", width: 26 },
        { key: "city", header: "City", width: 16 },
        { key: "branch_name", header: "Branch", width: 20 },
        { key: "highest_qualification", header: "Qualification", width: 20 },
        { key: "lead_code", header: "CRM Lead ID", width: 16 },
        { key: "status", header: "Status", width: 14 },
        { key: "joined_at", header: "Joined On", width: 14 },
      ];

      const exportRows = rows.map((s) => ({
        student_code: s.student_code,
        full_name: s.full_name,
        phone: s.phone_normalized ?? s.phone,
        email: s.email ?? "",
        city: s.city ?? "",
        branch_name: s.branch_name ?? "",
        highest_qualification: s.highest_qualification ?? "",
        lead_code: s.lead_code ?? "",
        status: s.status,
        joined_at: s.joined_at,
      }));

      await writeAuditLog({
        actorId: actor.id,
        module: "academics",
        action: `export_${formatParam}`,
        entityType: "student",
        newData: { count: exportRows.length },
      });

      return buildFileResponse("endowit-students", formatParam, "Students", columns, exportRows);
    }

    if (entity === "general_ledger") {
      const actor = await requireAnyPermission(["finance.reports.export", "finance:export"]);
      const rows = await collectAllPages((page, pageSize) =>
        listGeneralLedger({ page, pageSize })
      );
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "entry_number", header: "Voucher #", width: 18 },
        { key: "entry_date", header: "Date (IST)", width: 14 },
        { key: "branch_code", header: "Branch", width: 10 },
        { key: "account_code", header: "Account Code", width: 14 },
        { key: "account_name", header: "GL Account", width: 28 },
        { key: "source_type", header: "Source", width: 16 },
        { key: "particulars", header: "Particulars", width: 36 },
        { key: "debit_inr", header: "Debit (INR)", width: 16 },
        { key: "credit_inr", header: "Credit (INR)", width: 16 },
      ];
      const exportRows = rows.map((r) => ({
        entry_number: r.entry_number,
        entry_date: r.entry_date,
        branch_code: r.branch_code,
        account_code: r.account_code,
        account_name: r.account_name,
        source_type: r.source_type,
        particulars: r.line_description || r.entry_description,
        debit_inr: r.debit_inr,
        credit_inr: r.credit_inr,
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "finance",
        action: `export_${formatParam}`,
        entityType: "general_ledger",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-general-ledger", formatParam, "GeneralLedger", columns, exportRows);
    }

    if (entity === "trial_balance") {
      const actor = await requireAnyPermission(["finance.reports.export", "finance:export"]);
      const branchId = request.nextUrl.searchParams.get("branchId") ?? undefined;
      const statements = await getFinancialStatements({ branchId });
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "account_code", header: "Code", width: 12 },
        { key: "account_name", header: "GL Account", width: 32 },
        { key: "account_type", header: "Class", width: 14 },
        { key: "total_debit_inr", header: "Total Debit (INR)", width: 18 },
        { key: "total_credit_inr", header: "Total Credit (INR)", width: 18 },
        { key: "net_balance_inr", header: "Net Balance (INR)", width: 18 },
      ];
      const exportRows = statements.trialBalance.map((t) => ({
        account_code: t.account_code,
        account_name: t.account_name,
        account_type: t.account_type,
        total_debit_inr: t.total_debit_inr,
        total_credit_inr: t.total_credit_inr,
        net_balance_inr: t.net_balance_inr,
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "finance",
        action: `export_${formatParam}`,
        entityType: "trial_balance",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-trial-balance", formatParam, "TrialBalance", columns, exportRows);
    }

    if (entity === "ar_aging") {
      const actor = await requireAnyPermission(["finance.reports.export", "finance:export"]);
      const ar = await listAccountsReceivableAging();
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "invoice_number", header: "Invoice #", width: 18 },
        { key: "branch_code", header: "Branch", width: 10 },
        { key: "student_code", header: "Student ID", width: 16 },
        { key: "student_name", header: "Student Name", width: 26 },
        { key: "due_date", header: "Due Date", width: 14 },
        { key: "days_past_due", header: "Days Overdue", width: 14 },
        { key: "aging_bucket", header: "Bucket", width: 14 },
        { key: "total_inr", header: "Invoice Total (INR)", width: 18 },
        { key: "balance_inr", header: "Outstanding (INR)", width: 18 },
      ];
      const exportRows = ar.rows.map((r) => ({
        invoice_number: r.invoice_number,
        branch_code: r.branch_code ?? "MAIN",
        student_code: r.student_code,
        student_name: r.student_name,
        due_date: r.due_date,
        days_past_due: r.days_past_due,
        aging_bucket: r.aging_bucket,
        total_inr: r.total_inr,
        balance_inr: r.balance_inr,
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "finance",
        action: `export_${formatParam}`,
        entityType: "ar_aging",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-ar-aging", formatParam, "AR_Aging", columns, exportRows);
    }

    if (entity === "gst_summary") {
      const actor = await requireAnyPermission(["finance.reports.export", "finance:export"]);
      const gstRows = await listGstBranchSummaries();
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "branch_code", header: "Branch", width: 12 },
        { key: "branch_name", header: "Branch Name", width: 24 },
        { key: "branch_gstin", header: "GSTIN", width: 18 },
        { key: "net_taxable_sales_inr", header: "Net Taxable Sales", width: 18 },
        { key: "output_cgst_inr", header: "Output CGST", width: 16 },
        { key: "output_sgst_inr", header: "Output SGST", width: 16 },
        { key: "output_igst_inr", header: "Output IGST", width: 16 },
        { key: "input_cgst_inr", header: "Input CGST ITC", width: 16 },
        { key: "input_sgst_inr", header: "Input SGST ITC", width: 16 },
        { key: "input_igst_inr", header: "Input IGST ITC", width: 16 },
      ];
      const exportRows = gstRows.map((g) => ({ ...g }));
      await writeAuditLog({
        actorId: actor.id,
        module: "finance",
        action: `export_${formatParam}`,
        entityType: "gst_summary",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-gst-summary", formatParam, "GST_Summary", columns, exportRows);
    }

    if (entity === "employees") {
      const actor = await requireAnyPermission(["hr.reports.export", "hr:export"]);
      const { employees } = await listEmployees({
        branchId: request.nextUrl.searchParams.get("branchId") ?? undefined,
      });
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "employee_code", header: "Employee ID", width: 16 },
        { key: "full_name", header: "Full Name", width: 26 },
        { key: "department_name", header: "Department", width: 22 },
        { key: "designation", header: "Designation", width: 22 },
        { key: "branch_name", header: "Branch", width: 18 },
        { key: "joining_date", header: "Joining Date", width: 14 },
        { key: "employment_type", header: "Type", width: 14 },
        { key: "status", header: "Status", width: 14 },
        { key: "phone", header: "Phone", width: 16 },
        { key: "pan_masked", header: "PAN (Masked)", width: 16 },
      ];
      const exportRows = employees.map((e) => ({
        employee_code: e.employee_code,
        full_name: e.full_name,
        department_name: e.department_name ?? e.department,
        designation: e.designation,
        branch_name: e.branch_name ?? "Main",
        joining_date: e.joining_date,
        employment_type: e.employment_type,
        status: e.status,
        phone: e.phone ?? "",
        pan_masked: e.pan_masked ?? "",
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "hr",
        action: `export_${formatParam}`,
        entityType: "employees",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-employees", formatParam, "Employees", columns, exportRows);
    }

    if (entity === "staff_attendance") {
      const actor = await requireAnyPermission(["hr.reports.export", "hr:export"]);
      const monthYear = request.nextUrl.searchParams.get("monthYear") ?? undefined;
      const att = await listAttendanceData({ monthYear });
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "employee_code", header: "Employee ID", width: 16 },
        { key: "employee_name", header: "Employee Name", width: 26 },
        { key: "month_year", header: "Month", width: 12 },
        { key: "present_days", header: "Present", width: 10 },
        { key: "half_days", header: "Half Day", width: 10 },
        { key: "absent_days", header: "Absent", width: 10 },
        { key: "leave_days", header: "Leave", width: 10 },
        { key: "late_days", header: "Late Days", width: 12 },
        { key: "working_hours", header: "Work Hours", width: 14 },
        { key: "overtime_hours", header: "OT Hours", width: 14 },
      ];
      const exportRows = att.monthlySummary.map((r) => ({
        employee_code: r.employee_code,
        employee_name: r.employee_name,
        month_year: r.month_year,
        present_days: r.present_days,
        half_days: r.half_days,
        absent_days: r.absent_days,
        leave_days: r.leave_days,
        late_days: r.late_days,
        working_hours: Number((r.total_working_minutes / 60).toFixed(2)),
        overtime_hours: Number((r.total_overtime_minutes / 60).toFixed(2)),
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "hr",
        action: `export_${formatParam}`,
        entityType: "staff_attendance",
        newData: { monthYear: att.targetMonth, count: exportRows.length },
      });
      return buildFileResponse("endowit-staff-attendance", formatParam, "StaffAttendance", columns, exportRows);
    }

    if (entity === "payroll") {
      const actor = await requireAnyPermission(["hr.reports.export", "hr:export"]);
      const data = await listPayrollData({
        branchId: request.nextUrl.searchParams.get("branchId") ?? undefined,
        monthYear: request.nextUrl.searchParams.get("monthYear") ?? undefined,
      });
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "payslip_number", header: "Payslip #", width: 18 },
        { key: "month_year", header: "Month", width: 12 },
        { key: "employee_code", header: "Emp ID", width: 16 },
        { key: "employee_name", header: "Employee Name", width: 26 },
        { key: "paid_days", header: "Paid Days", width: 12 },
        { key: "lop_days", header: "LOP Days", width: 12 },
        { key: "gross_inr", header: "Gross Earned (INR)", width: 18 },
        { key: "deductions_inr", header: "Deductions (INR)", width: 18 },
        { key: "net_pay_inr", header: "Net Pay (INR)", width: 18 },
        { key: "status", header: "Status", width: 14 },
      ];
      const exportRows = data.runs.map((r) => ({
        payslip_number: r.payslip_number ?? "",
        month_year: r.month_year,
        employee_code: r.employee_code,
        employee_name: r.employee_name,
        paid_days: r.paid_days,
        lop_days: r.lop_days,
        gross_inr: Number((r.basic_inr + r.allowances_inr).toFixed(2)),
        deductions_inr: r.deductions_inr,
        net_pay_inr: r.net_pay_inr,
        status: r.status,
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "hr",
        action: `export_${formatParam}`,
        entityType: "payroll",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-payroll", formatParam, "Payroll", columns, exportRows);
    }

    if (entity === "assets_register") {
      const actor = await requireAnyPermission(["assets.reports.view", "assets.register.view", "inventory:export"]);
      const reg = await listAssetsRegister({
        branchId: request.nextUrl.searchParams.get("branchId") ?? undefined,
        page: 1,
        pageSize: 100,
      });
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "asset_code", header: "Asset Code", width: 16 },
        { key: "asset_name", header: "Asset Name", width: 28 },
        { key: "category_name", header: "Category", width: 18 },
        { key: "brand_model", header: "Brand / Model", width: 22 },
        { key: "serial_number", header: "Serial Number", width: 20 },
        { key: "branch_name", header: "Branch", width: 18 },
        { key: "department_name", header: "Department", width: 18 },
        { key: "location", header: "Location", width: 18 },
        { key: "purchase_date", header: "Purchase Date", width: 14 },
        { key: "purchase_cost_inr", header: "Cost (INR)", width: 16 },
        { key: "warranty_end_date", header: "Warranty End", width: 14 },
        { key: "condition", header: "Condition", width: 14 },
        { key: "status", header: "Status", width: 14 },
      ];
      const exportRows = reg.rows.map((a) => ({
        asset_code: a.asset_code,
        asset_name: a.asset_name,
        category_name: a.category_name,
        brand_model: [a.brand, a.model].filter(Boolean).join(" "),
        serial_number: a.serial_number ?? "",
        branch_name: a.branch_name ?? "",
        department_name: a.department_name ?? "",
        location: a.location ?? "",
        purchase_date: a.purchase_date ?? "",
        purchase_cost_inr: a.purchase_cost_inr,
        warranty_end_date: a.warranty_end_date ?? "",
        condition: a.condition,
        status: a.status,
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "inventory",
        action: `export_${formatParam}`,
        entityType: "assets_register",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-assets-register", formatParam, "AssetsRegister", columns, exportRows);
    }

    if (entity === "assets_warranty") {
      const actor = await requireAnyPermission(["assets.warranty.view", "assets.reports.view", "inventory:export"]);
      const wData = await listWarrantyAlertsData();
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "asset_code", header: "Asset Code", width: 16 },
        { key: "asset_name", header: "Asset Name", width: 26 },
        { key: "branch_name", header: "Branch", width: 18 },
        { key: "warranty_provider", header: "Provider", width: 22 },
        { key: "warranty_reference_no", header: "Ref #", width: 18 },
        { key: "warranty_end_date", header: "Expiry Date", width: 14 },
        { key: "warranty_status", header: "Warranty Status", width: 16 },
        { key: "days_remaining", header: "Days Remaining", width: 14 },
      ];
      const exportRows = wData.allTracked.map((a) => ({
        asset_code: a.asset_code,
        asset_name: a.asset_name,
        branch_name: a.branch_name ?? "",
        warranty_provider: a.warranty_provider ?? "",
        warranty_reference_no: a.warranty_reference_no ?? "",
        warranty_end_date: a.warranty_end_date ?? "",
        warranty_status: a.warranty_status,
        days_remaining: a.warranty_days_remaining ?? "",
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "inventory",
        action: `export_${formatParam}`,
        entityType: "assets_warranty",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-assets-warranty", formatParam, "AssetsWarranty", columns, exportRows);
    }

    if (entity === "marketing_campaigns") {
      const actor = await requireAnyPermission(["marketing.reports.export", "crm:export", "reports:export"]);
      const data = await listMarketingCampaignsAndAnalytics({
        platform: request.nextUrl.searchParams.get("platform") ?? "all",
        search,
        page: 1,
        pageSize: 500,
      });
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "name", header: "Campaign Name", width: 28 },
        { key: "platform", header: "Platform", width: 14 },
        { key: "external_campaign_id", header: "External ID", width: 18 },
        { key: "course_title", header: "Course", width: 22 },
        { key: "status", header: "Status", width: 12 },
        { key: "metric_source", header: "Metric Source", width: 16 },
        { key: "spend_inr", header: "Spend (INR)", width: 14 },
        { key: "impressions", header: "Impressions", width: 14 },
        { key: "clicks", header: "Clicks", width: 12 },
        { key: "leads_generated", header: "CRM Leads", width: 12 },
        { key: "admissions_count", header: "Registrations", width: 14 },
        { key: "cost_per_lead_inr", header: "CPL (INR)", width: 14 },
        { key: "conversion_rate_pct", header: "Conv %", width: 10 },
        { key: "verified_revenue_inr", header: "Verified Revenue (INR)", width: 20 },
      ];
      const exportRows = data.allRows.map((c) => ({
        name: c.name,
        platform: c.platform,
        external_campaign_id: c.external_campaign_id ?? "",
        course_title: c.course_title ?? "",
        status: c.status,
        metric_source: c.metric_source,
        spend_inr: c.spend_inr,
        impressions: c.impressions,
        clicks: c.clicks,
        leads_generated: c.leads_generated,
        admissions_count: c.admissions_count,
        cost_per_lead_inr: c.cost_per_lead_inr,
        conversion_rate_pct: c.conversion_rate_pct,
        verified_revenue_inr: c.verified_revenue_inr,
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "marketing",
        action: `export_${formatParam}`,
        entityType: "marketing_campaigns",
        newData: { count: exportRows.length },
      });
      return buildFileResponse("endowit-marketing-campaigns", formatParam, "MarketingCampaigns", columns, exportRows);
    }

    if (entity === "marketing_leads_attribution") {
      const actor = await requireAnyPermission(["marketing.reports.export", "crm:export", "reports:export"]);
      const rows = await listMarketingAttributionExportRows();
      const columns: ExportColumn<Record<string, unknown>>[] = [
        { key: "lead_code", header: "Lead Code", width: 16 },
        { key: "full_name", header: "Full Name", width: 24 },
        { key: "phone_normalized", header: "Phone", width: 16 },
        { key: "initial_source", header: "Initial Source", width: 18 },
        { key: "initial_campaign", header: "Initial Campaign", width: 26 },
        { key: "utm_source", header: "UTM Source", width: 16 },
        { key: "utm_medium", header: "UTM Medium", width: 16 },
        { key: "utm_campaign", header: "UTM Campaign", width: 22 },
        { key: "course", header: "Interested Course", width: 24 },
        { key: "stage", header: "CRM Stage", width: 16 },
        { key: "converted", header: "Converted", width: 12 },
        { key: "created_ist", header: "Captured (IST)", width: 24 },
      ];
      const exportRows = rows.map((r) => ({
        ...r,
        created_ist: formatISTDateTime(r.created_at),
      }));
      await writeAuditLog({
        actorId: actor.id,
        module: "marketing",
        action: `export_${formatParam}`,
        entityType: "marketing_leads_attribution",
        newData: { count: exportRows.length },
      });
      return buildFileResponse(
        "endowit-marketing-attribution",
        formatParam,
        "LeadAttribution",
        columns,
        exportRows
      );
    }

    return NextResponse.json({ error: `Unsupported export entity: ${entity}` }, { status: 404 });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    const message = error instanceof Error ? error.message : "Export failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function buildFileResponse(
  baseFilename: string,
  format: "csv" | "xlsx",
  sheetName: string,
  columns: ExportColumn<Record<string, unknown>>[],
  rows: Record<string, unknown>[]
) {
  if (format === "xlsx") {
    const buffer = await generateXLSX(sheetName, columns, rows);
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${baseFilename}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const csv = generateCSV(columns, rows);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${baseFilename}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
