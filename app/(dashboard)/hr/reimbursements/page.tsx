import { ReimbursementsClient } from "@/components/hr/ReimbursementsClient";
import { listReimbursementsData } from "@/modules/hr/operations/queries";

export const dynamic = "force-dynamic";

export default async function HrReimbursementsPage() {
  const data = await listReimbursementsData();
  return (
    <ReimbursementsClient
      employees={data.employees}
      myEmployee={data.myEmployee}
      claims={data.claims}
      bankAccounts={data.bankAccounts}
      canApprove={data.canApprove}
      canSubmit={data.canSubmit}
    />
  );
}
