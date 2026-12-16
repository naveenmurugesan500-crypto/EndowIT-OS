import { describe, expect, it } from "vitest";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import type { PermissionCode } from "@/lib/permissions/matrix";

describe("RBAC permission checks", () => {
  it("enforces role matrix defaults accurately", () => {
    expect(hasPermission("counselor", "crm:create")).toBe(true);
    expect(hasPermission("counselor", "crm.leads.view")).toBe(true);
    expect(hasPermission("counselor", "crm.leads.view_all")).toBe(false);
    expect(hasPermission("counselor", "crm.leads.assign")).toBe(false);
    expect(hasPermission("counselor", "crm.leads.delete")).toBe(false);
    expect(hasPermission("team_manager", "crm.leads.view_all")).toBe(true);
    expect(hasPermission("team_manager", "crm.leads.assign")).toBe(true);
    expect(hasPermission("team_manager", "crm.leads.delete")).toBe(false);
    expect(hasPermission("counselor", "hr:payroll_manage")).toBe(false);
    expect(hasPermission("trainer", "attendance:mark_own")).toBe(true);
    expect(hasPermission("accountant", "finance:approve")).toBe(true);
    expect(hasPermission("admin", "settings:manage_roles")).toBe(false);
    expect(hasPermission("super_admin", "settings:manage_roles")).toBe(true);
  });

  it("blocks inactive users even if permissions exist", () => {
    const inactiveProfile = {
      roleSlug: "super_admin" as const,
      isActive: false,
      permissions: new Set<PermissionCode>(["crm:read"]),
    };
    expect(hasPermission(inactiveProfile, "crm:read")).toBe(false);
  });

  it("supports checking any permission from a list", () => {
    expect(hasAnyPermission("placement_officer", ["finance:create", "placement:create"])).toBe(
      true
    );
    expect(hasAnyPermission("viewer", ["finance:create", "placement:create"])).toBe(false);
  });

  it("synchronizes all 16 Milestone 3 academics permissions accurately across roles", () => {
    expect(hasPermission("team_manager", "academics.courses.manage")).toBe(false);
    expect(hasPermission("team_manager", "academics.batches.manage")).toBe(true);
    expect(hasPermission("team_manager", "academics.certificates.manage")).toBe(true);

    expect(hasPermission("trainer", "academics.attendance.manage")).toBe(true);
    expect(hasPermission("trainer", "academics.assessments.manage")).toBe(true);
    expect(hasPermission("trainer", "academics.students.manage")).toBe(false);
    expect(hasPermission("trainer", "academics.certificates.manage")).toBe(false);

    expect(hasPermission("counselor", "academics.students.manage")).toBe(true);
    expect(hasPermission("counselor", "academics.enrollments.manage")).toBe(true);
    expect(hasPermission("counselor", "academics.attendance.manage")).toBe(false);

    expect(hasPermission("accountant", "academics.enrollments.view")).toBe(true);
    expect(hasPermission("accountant", "academics.enrollments.manage")).toBe(false);
    expect(hasPermission("hr_manager", "academics.courses.view")).toBe(false);
    expect(hasPermission("viewer", "academics.timetable.view")).toBe(true);
    expect(hasPermission("viewer", "academics.students.view")).toBe(false);
  });

  it("synchronizes all 23 Milestone 4 finance permissions accurately across roles", () => {
    expect(hasPermission("accountant", "finance.accounts.manage")).toBe(true);
    expect(hasPermission("accountant", "finance.journals.post")).toBe(true);
    expect(hasPermission("accountant", "finance.journals.reverse")).toBe(true);
    expect(hasPermission("accountant", "finance.periods.manage")).toBe(true);
    expect(hasPermission("accountant", "finance.refunds.manage")).toBe(true);
    expect(hasPermission("accountant", "finance.payables.manage")).toBe(true);
    expect(hasPermission("accountant", "finance.banking.reconcile")).toBe(true);
    expect(hasPermission("accountant", "finance.gst.manage")).toBe(true);
    expect(hasPermission("accountant", "finance.reports.export")).toBe(true);

    expect(hasPermission("team_manager", "finance.expenses.approve")).toBe(true);
    expect(hasPermission("team_manager", "finance.journals.post")).toBe(false);
    expect(hasPermission("team_manager", "finance.periods.manage")).toBe(false);

    expect(hasPermission("counselor", "finance.invoices.manage")).toBe(true);
    expect(hasPermission("counselor", "finance.payments.collect")).toBe(true);
    expect(hasPermission("counselor", "finance.refunds.manage")).toBe(false);
    expect(hasPermission("counselor", "finance.journals.post")).toBe(false);

    expect(hasPermission("hr_manager", "finance.reports.view")).toBe(true);
    expect(hasPermission("hr_manager", "finance.invoices.view")).toBe(false);

    expect(hasPermission("trainer", "finance.invoices.view")).toBe(false);
    expect(hasPermission("viewer", "finance.reports.view")).toBe(false);
  });

  it("synchronizes all 23 Milestone 5 HR & payroll permissions accurately across roles", () => {
    expect(hasPermission("hr_manager", "hr.organization.manage")).toBe(true);
    expect(hasPermission("hr_manager", "hr.employees.sensitive")).toBe(true);
    expect(hasPermission("hr_manager", "hr.salary.manage")).toBe(true);
    expect(hasPermission("hr_manager", "hr.payroll.manage")).toBe(true);
    expect(hasPermission("hr_manager", "hr.payroll.approve")).toBe(false);
    expect(hasPermission("hr_manager", "hr.payroll.reverse")).toBe(false);

    expect(hasPermission("accountant", "hr.salary.view")).toBe(true);
    expect(hasPermission("accountant", "hr.salary.manage")).toBe(false);
    expect(hasPermission("accountant", "hr.payroll.approve")).toBe(true);
    expect(hasPermission("accountant", "hr.payroll.reverse")).toBe(true);
    expect(hasPermission("accountant", "hr.reimbursements.approve")).toBe(true);
    expect(hasPermission("accountant", "hr.employees.sensitive")).toBe(true);

    expect(hasPermission("team_manager", "hr.employees.view")).toBe(true);
    expect(hasPermission("team_manager", "hr.employees.sensitive")).toBe(false);
    expect(hasPermission("team_manager", "hr.salary.view")).toBe(false);
    expect(hasPermission("team_manager", "hr.payroll.view")).toBe(false);
    expect(hasPermission("team_manager", "hr.leave.approve")).toBe(true);
    expect(hasPermission("team_manager", "hr.performance.manage")).toBe(true);

    expect(hasPermission("counselor", "hr.attendance.self")).toBe(true);
    expect(hasPermission("counselor", "hr.leave.apply")).toBe(true);
    expect(hasPermission("counselor", "hr.reimbursements.manage")).toBe(true);
    expect(hasPermission("counselor", "hr.employees.view")).toBe(false);
    expect(hasPermission("viewer", "hr.attendance.self")).toBe(false);
  });

  it("synchronizes all 14 Asset & Equipment permissions accurately across roles", () => {
    expect(hasPermission("super_admin", "assets.settings.manage")).toBe(true);
    expect(hasPermission("admin", "assets.register.archive")).toBe(true);

    expect(hasPermission("team_manager", "assets.register.create")).toBe(true);
    expect(hasPermission("team_manager", "assets.assignments.manage")).toBe(true);
    expect(hasPermission("team_manager", "assets.transfers.manage")).toBe(true);
    expect(hasPermission("team_manager", "assets.maintenance.manage")).toBe(true);
    expect(hasPermission("team_manager", "assets.register.archive")).toBe(false);
    expect(hasPermission("team_manager", "assets.settings.manage")).toBe(false);

    expect(hasPermission("accountant", "assets.reports.view")).toBe(true);
    expect(hasPermission("accountant", "assets.register.create")).toBe(false);

    expect(hasPermission("hr_manager", "assets.assignments.view")).toBe(true);
    expect(hasPermission("hr_manager", "assets.maintenance.view")).toBe(false);

    expect(hasPermission("trainer", "assets.assignments.view")).toBe(true);
    expect(hasPermission("trainer", "assets.register.view")).toBe(false);

    expect(hasPermission("viewer", "assets.dashboard.view")).toBe(false);
    expect(hasPermission("viewer", "assets.register.view")).toBe(false);
  });

  it("synchronizes all 13 Marketing Automation permissions accurately across roles", () => {
    expect(hasPermission("super_admin", "marketing.settings.manage")).toBe(true);
    expect(hasPermission("admin", "marketing.integrations.manage")).toBe(true);

    expect(hasPermission("team_manager", "marketing.dashboard.view")).toBe(true);
    expect(hasPermission("team_manager", "marketing.campaigns.manage")).toBe(true);
    expect(hasPermission("team_manager", "marketing.automation.execute")).toBe(true);
    expect(hasPermission("team_manager", "marketing.integrations.manage")).toBe(false);
    expect(hasPermission("team_manager", "marketing.webhooks.manage")).toBe(false);
    expect(hasPermission("team_manager", "marketing.settings.manage")).toBe(false);

    expect(hasPermission("counselor", "marketing.campaigns.view")).toBe(true);
    expect(hasPermission("counselor", "marketing.automation.manage")).toBe(false);
    expect(hasPermission("accountant", "marketing.analytics.view")).toBe(true);

    expect(hasPermission("trainer", "marketing.dashboard.view")).toBe(false);
    expect(hasPermission("viewer", "marketing.dashboard.view")).toBe(false);
  });

  it("synchronizes all 4 Milestone 8 Analytics permissions accurately across roles", () => {
    expect(hasPermission("super_admin", "analytics.view")).toBe(true);
    expect(hasPermission("admin", "analytics.marketing.view")).toBe(true);
    expect(hasPermission("team_manager", "analytics.crm.view")).toBe(true);
    expect(hasPermission("team_manager", "analytics.academics.view")).toBe(true);

    expect(hasPermission("counselor", "analytics.crm.view")).toBe(true);
    expect(hasPermission("counselor", "analytics.academics.view")).toBe(false);

    expect(hasPermission("trainer", "analytics.academics.view")).toBe(true);
    expect(hasPermission("trainer", "analytics.crm.view")).toBe(false);

    expect(hasPermission("accountant", "analytics.marketing.view")).toBe(true);
    expect(hasPermission("accountant", "analytics.crm.view")).toBe(false);

    expect(hasPermission("hr_manager", "analytics.view")).toBe(true);
    expect(hasPermission("hr_manager", "analytics.marketing.view")).toBe(false);

    expect(hasPermission("placement_officer", "analytics.view")).toBe(false);
    expect(hasPermission("viewer", "analytics.crm.view")).toBe(true);
    expect(hasPermission("viewer", "analytics.marketing.view")).toBe(false);
  });

  it("synchronizes all 5 Milestone 8 Part 2 Analytics permissions accurately across roles", () => {
    expect(hasPermission("super_admin", "analytics.finance.view")).toBe(true);
    expect(hasPermission("admin", "analytics.management.view")).toBe(true);
    expect(hasPermission("team_manager", "analytics.finance.view")).toBe(true);
    expect(hasPermission("team_manager", "analytics.assets.view")).toBe(true);
    expect(hasPermission("team_manager", "analytics.reports.export")).toBe(true);

    expect(hasPermission("accountant", "analytics.finance.view")).toBe(true);
    expect(hasPermission("accountant", "analytics.hr.view")).toBe(true);
    expect(hasPermission("accountant", "analytics.reports.export")).toBe(true);

    expect(hasPermission("hr_manager", "analytics.hr.view")).toBe(true);
    expect(hasPermission("hr_manager", "analytics.management.view")).toBe(true);
    expect(hasPermission("hr_manager", "analytics.finance.view")).toBe(false);

    expect(hasPermission("counselor", "analytics.finance.view")).toBe(false);
    expect(hasPermission("counselor", "analytics.hr.view")).toBe(false);
    expect(hasPermission("counselor", "analytics.reports.export")).toBe(false);
    expect(hasPermission("trainer", "analytics.assets.view")).toBe(false);
    expect(hasPermission("viewer", "analytics.management.view")).toBe(false);
  });
});
