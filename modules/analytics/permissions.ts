import { hasPermission } from "@/lib/permissions/rbac";
import type { PermissionCode, RoleSlug } from "@/lib/permissions/matrix";

export interface AnalyticsTabsAccess {
  overview: boolean;
  management: boolean;
  crm: boolean;
  academics: boolean;
  marketing: boolean;
  finance: boolean;
  hr: boolean;
  assets: boolean;
  reports: boolean;
}

export function getAnalyticsTabsAccess(user: {
  roleSlug: RoleSlug;
  isActive: boolean;
  permissions: Set<PermissionCode>;
}): AnalyticsTabsAccess {
  return {
    overview: hasPermission(user, "analytics.view"),
    management: hasPermission(user, "analytics.management.view"),
    crm: hasPermission(user, "analytics.crm.view"),
    academics: hasPermission(user, "analytics.academics.view"),
    marketing: hasPermission(user, "analytics.marketing.view"),
    finance: hasPermission(user, "analytics.finance.view"),
    hr: hasPermission(user, "analytics.hr.view"),
    assets: hasPermission(user, "analytics.assets.view"),
    reports: hasPermission(user, "analytics.reports.export"),
  };
}
