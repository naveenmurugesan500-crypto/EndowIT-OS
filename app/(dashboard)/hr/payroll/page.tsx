import { PayrollClient } from "@/components/hr/PayrollClient";
import { listPayrollData } from "@/modules/hr/payroll/queries";

export const dynamic = "force-dynamic";

export default async function HrPayrollPage(context: {
  searchParams: Promise<{ branchId?: string; monthYear?: string }>;
}) {
  const sp = await context.searchParams;
  const data = await listPayrollData({
    branchId: sp.branchId,
    monthYear: sp.monthYear,
  });

  return (
    <PayrollClient
      branches={data.branches}
      batches={data.batches}
      runs={data.runs}
      bankAccounts={data.bankAccounts}
      canManagePayroll={data.canManagePayroll}
      canApprovePayroll={data.canApprovePayroll}
      canReversePayroll={data.canReversePayroll}
      canExport={data.canExport}
    />
  );
}
