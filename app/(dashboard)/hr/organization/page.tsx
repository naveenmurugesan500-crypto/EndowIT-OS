import { OrganizationClient } from "@/components/hr/OrganizationClient";
import { listOrganizationSetup } from "@/modules/hr/employees/queries";

export const dynamic = "force-dynamic";

export default async function HrOrganizationPage() {
  const setup = await listOrganizationSetup();
  return (
    <OrganizationClient
      departments={setup.departments}
      designations={setup.designations}
      canManageOrg={setup.canManageOrg}
    />
  );
}
