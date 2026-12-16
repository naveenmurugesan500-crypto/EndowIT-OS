import { PayslipsClient } from "@/components/hr/PayslipsClient";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { listPayslipsData } from "@/modules/hr/payroll/queries";

export const dynamic = "force-dynamic";

export default async function HrPayslipsPage() {
  const [user, data] = await Promise.all([getCurrentUser(), listPayslipsData()]);
  const canSendEmail = Boolean(
    user &&
      (hasPermission(user, "hr.payroll.approve") ||
        hasPermission(user, "hr.payroll.manage") ||
        hasPermission(user, "hr:payroll_manage"))
  );

  return (
    <PayslipsClient
      payslips={data.payslips}
      canExport={data.canExport}
      canSendEmail={canSendEmail}
    />
  );
}
