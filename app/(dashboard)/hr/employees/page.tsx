import { EmployeesClient } from "@/components/hr/EmployeesClient";
import { requireAnyPermission } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import {
  listEmployees,
  listLinkableUserProfiles,
  listOrganizationSetup,
} from "@/modules/hr/employees/queries";

export const dynamic = "force-dynamic";

export default async function HrEmployeesPage() {
  const actor = await requireAnyPermission(["hr.employees.view", "hr:read"]);
  const canManage =
    hasPermission(actor, "hr.employees.manage") || hasPermission(actor, "hr:create");

  const [empResult, setup, profiles] = await Promise.all([
    listEmployees(),
    listOrganizationSetup(),
    canManage ? listLinkableUserProfiles() : Promise.resolve([]),
  ]);

  return (
    <EmployeesClient
      employees={empResult.employees}
      branches={setup.branches}
      departments={setup.departments}
      designations={setup.designations}
      shifts={setup.shifts}
      linkableProfiles={profiles}
      canManageEmployees={empResult.canManageEmployees}
      canExport={hasAnyPermission(actor, ["hr.reports.export", "hr:export", "reports:export"])}
    />
  );
}
