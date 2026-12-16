import { SalaryClient } from "@/components/hr/SalaryClient";
import { listSalaryAndAdvancesData } from "@/modules/hr/payroll/queries";

export const dynamic = "force-dynamic";

export default async function HrSalaryPage() {
  const data = await listSalaryAndAdvancesData();
  return (
    <SalaryClient
      employees={data.employees}
      structures={data.structures}
      advances={data.advances}
      bankAccounts={data.bankAccounts}
      canManageSalary={data.canManageSalary}
      canApproveDisbursement={data.canApproveDisbursement}
    />
  );
}
