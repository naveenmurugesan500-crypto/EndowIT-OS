import type { PermissionCode } from "@/lib/permissions/matrix";

export type AnalyticsReportKey =
  | "lead_performance"
  | "counselor_performance"
  | "admissions"
  | "student_enrollment"
  | "attendance"
  | "revenue"
  | "expenses"
  | "profit_loss"
  | "fee_collection"
  | "marketing_campaigns"
  | "hr_attendance"
  | "payroll_summary"
  | "asset_register";

export interface ReportCatalogItem {
  key: AnalyticsReportKey;
  title: string;
  category: "CRM" | "Academics" | "Finance" | "Marketing" | "HR" | "Assets";
  description: string;
  requiredPermissionsAny: PermissionCode[];
}

export const ANALYTICS_REPORT_CATALOG: ReportCatalogItem[] = [
  {
    key: "lead_performance",
    title: "Lead Performance Report",
    category: "CRM",
    description: "Captured CRM leads with initial source, campaign, stage, branch & timestamps.",
    requiredPermissionsAny: ["crm.leads.view", "crm.leads.view_all", "analytics.crm.view"],
  },
  {
    key: "counselor_performance",
    title: "Counselor Performance Report",
    category: "CRM",
    description: "Assigned leads, contacted, qualified, admissions & avg response velocity per counselor.",
    requiredPermissionsAny: ["crm.leads.view", "crm.leads.view_all", "analytics.crm.view"],
  },
  {
    key: "admissions",
    title: "Admissions Report",
    category: "Academics",
    description: "Confirmed admissions linking students, courses, batches, and net fees.",
    requiredPermissionsAny: ["academics.enrollments.view", "analytics.academics.view"],
  },
  {
    key: "student_enrollment",
    title: "Student Enrollment Report",
    category: "Academics",
    description: "Enrollment fee snapshots, discounts, payment statuses & lifecycle states.",
    requiredPermissionsAny: ["academics.students.view", "academics.enrollments.view"],
  },
  {
    key: "attendance",
    title: "Student Attendance Report",
    category: "Academics",
    description: "Batch-wise session attendance counts (present, absent, late, leave).",
    requiredPermissionsAny: ["academics.attendance.view", "analytics.academics.view"],
  },
  {
    key: "revenue",
    title: "Revenue & Billed Invoices Report",
    category: "Finance",
    description: "Non-void invoices distinguishing billed total, credited, paid & balance INR.",
    requiredPermissionsAny: ["finance.reports.view", "finance.invoices.view"],
  },
  {
    key: "expenses",
    title: "Expenses Report",
    category: "Finance",
    description: "Approved & paid expenses across categories, vendors & branches.",
    requiredPermissionsAny: ["finance.expenses.view", "finance.reports.view"],
  },
  {
    key: "profit_loss",
    title: "Profit & Loss Statement (GL)",
    category: "Finance",
    description: "Recognized income & expense accounts reconciled directly from General Ledger.",
    requiredPermissionsAny: ["finance.reports.view", "finance.journals.view"],
  },
  {
    key: "fee_collection",
    title: "Fee Collection & Receipts Report",
    category: "Finance",
    description: "Completed student fee receipts, payment methods, allocations & refunds.",
    requiredPermissionsAny: ["finance.payments.view", "finance.reports.view"],
  },
  {
    key: "marketing_campaigns",
    title: "Marketing Campaigns & ROAS Report",
    category: "Marketing",
    description: "Campaign spend, leads, CPL, CPA, CRM admissions & Finance-verified revenue.",
    requiredPermissionsAny: ["marketing.reports.export", "marketing.analytics.view", "analytics.marketing.view"],
  },
  {
    key: "hr_attendance",
    title: "HR Attendance Summary Report",
    category: "HR",
    description: "Aggregated staff attendance metrics per employee code (no confidential PII).",
    requiredPermissionsAny: ["hr.attendance.view", "hr:read"],
  },
  {
    key: "payroll_summary",
    title: "HR Payroll Batch & Department Summary",
    category: "HR",
    description: "Approved/paid monthly payroll totals by batch & department (no bank/PAN PII).",
    requiredPermissionsAny: ["hr.payroll.view", "hr:payroll_read"],
  },
  {
    key: "asset_register",
    title: "Asset & Equipment Register Report",
    category: "Assets",
    description: "Active equipment register, category, branch, status, purchase cost & warranty dates.",
    requiredPermissionsAny: ["assets.register.view", "analytics.assets.view"],
  },
];
