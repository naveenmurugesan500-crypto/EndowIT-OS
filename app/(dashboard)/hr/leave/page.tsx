import { LeaveClient } from "@/components/hr/LeaveClient";
import { listLeaveData } from "@/modules/hr/attendance/queries";

export const dynamic = "force-dynamic";

export default async function HrLeavePage() {
  const data = await listLeaveData();
  return (
    <LeaveClient
      employees={data.employees}
      myEmployee={data.myEmployee}
      leaveTypes={data.leaveTypes}
      requests={data.requests}
      balances={data.balances}
      canApprove={data.canApprove}
      canApply={data.canApply}
    />
  );
}
