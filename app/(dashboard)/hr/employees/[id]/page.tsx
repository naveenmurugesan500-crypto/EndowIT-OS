import { notFound } from "next/navigation";
import { EmployeeDetailClient } from "@/components/hr/EmployeeDetailClient";
import { getEmployeeDetail } from "@/modules/hr/employees/queries";

export const dynamic = "force-dynamic";

export default async function HrEmployeeDetailPage(context: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await context.params;
  const detail = await getEmployeeDetail(id);
  if (!detail) {
    notFound();
  }

  return (
    <EmployeeDetailClient
      employee={detail.employee}
      documents={detail.documents}
      leaveBalances={detail.leaveBalances}
      salaryStructure={detail.salaryStructure}
      payslips={detail.payslips}
      editOptions={detail.editOptions}
      canManageEmployees={detail.canManageEmployees}
      allowSensitive={detail.allowSensitive}
      allowSalary={detail.allowSalary}
    />
  );
}
