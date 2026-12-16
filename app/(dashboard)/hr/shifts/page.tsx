import { ShiftsClient } from "@/components/hr/ShiftsClient";
import { listOrganizationSetup } from "@/modules/hr/employees/queries";

export const dynamic = "force-dynamic";

export default async function HrShiftsPage() {
  const setup = await listOrganizationSetup();
  return (
    <ShiftsClient
      shifts={setup.shifts}
      holidays={setup.holidays}
      branches={setup.branches}
      canManageOrg={setup.canManageOrg}
    />
  );
}
