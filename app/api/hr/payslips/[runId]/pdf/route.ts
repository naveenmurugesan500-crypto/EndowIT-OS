import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { writeAuditLog } from "@/lib/auth/audit";
import { generatePayslipPDF } from "@/modules/hr/payslips/pdf";
import { getOrganizationSettings } from "@/modules/notifications/email";

export async function GET(
  _req: Request,
  context: { params: Promise<{ runId: string }> }
) {
  const actor = await getCurrentUser();
  if (!actor || !actor.isActive) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { runId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(runId)) {
    return NextResponse.json({ error: "Invalid payslip ID" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: run, error } = await supabase
    .from("payroll_runs")
    .select("*")
    .eq("id", runId)
    .single();

  if (error || !run) {
    return NextResponse.json({ error: "Payslip not found or access denied" }, { status: 404 });
  }

  const { data: emp } = await supabase
    .from("employees")
    .select(
      "id, profile_id, employee_code, full_name, department, designation, pan_masked, bank_name, bank_account_last4, ifsc_code, uan_number"
    )
    .eq("id", run.employee_id)
    .single();

  if (!emp) {
    return NextResponse.json({ error: "Employee record not found" }, { status: 404 });
  }

  const isSelf = emp.profile_id === actor.id;
  if (
    !isSelf &&
    !hasPermission(actor, "hr.payroll.view") &&
    !hasPermission(actor, "hr:payroll_read")
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (run.status !== "approved" && run.status !== "paid") {
    return NextResponse.json(
      { error: "Only finalized (approved or paid) payroll records can produce PDF payslips" },
      { status: 400 }
    );
  }

  const [{ data: batch }, { data: branch }, org] = await Promise.all([
    run.payroll_batch_id
      ? supabase.from("payroll_batches").select("batch_number").eq("id", run.payroll_batch_id).maybeSingle()
      : Promise.resolve({ data: null }),
    run.branch_id
      ? supabase.from("branches").select("name").eq("id", run.branch_id).maybeSingle()
      : Promise.resolve({ data: null }),
    getOrganizationSettings(),
  ]);

  const pdfBytes = await generatePayslipPDF(
    {
      id: run.id,
      payslip_number: run.payslip_number ?? `SLIP-${run.month_year}`,
      batch_number: batch?.batch_number ?? null,
      month_year: run.month_year,
      status: run.status,
      paid_on: run.paid_on,
      payment_reference: run.payment_reference,
      employee_code: emp.employee_code,
      employee_name: emp.full_name ?? emp.employee_code,
      department: emp.department,
      designation: emp.designation,
      branch_name: branch?.name ?? null,
      pan_masked: emp.pan_masked,
      bank_name: emp.bank_name,
      bank_account_last4: emp.bank_account_last4,
      ifsc_code: emp.ifsc_code,
      uan_number: emp.uan_number,
      working_days: Number(run.working_days ?? 30),
      paid_days: Number(run.paid_days ?? 30),
      lop_days: Number(run.lop_days ?? 0),
      basic_inr: Number(run.basic_inr),
      hra_inr: Number(run.hra_inr ?? 0),
      other_allowances_inr: Number(run.other_allowances_inr ?? 0),
      incentives_inr: Number(run.incentives_inr ?? 0),
      overtime_pay_inr: Number(run.overtime_pay_inr ?? 0),
      reimbursements_inr: Number(run.reimbursements_inr ?? 0),
      allowances_inr: Number(run.allowances_inr),
      lop_deduction_inr: Number(run.lop_deduction_inr ?? 0),
      pf_deduction_inr: Number(run.pf_deduction_inr ?? 0),
      pt_deduction_inr: Number(run.pt_deduction_inr ?? 0),
      tds_deduction_inr: Number(run.tds_deduction_inr ?? 0),
      advance_deduction_inr: Number(run.advance_deduction_inr ?? 0),
      other_deductions_inr: Number(run.other_deductions_inr ?? 0),
      deductions_inr: Number(run.deductions_inr),
      net_pay_inr: Number(run.net_pay_inr),
    },
    org
  );

  await writeAuditLog({
    actorId: actor.id,
    module: "hr",
    action: "download_payslip_pdf",
    entityType: "payroll_run",
    entityId: run.id,
    newData: {
      payslip_number: run.payslip_number,
      month_year: run.month_year,
    },
  });

  const safeFilename = (run.payslip_number ?? `Payslip-${run.month_year}`).replace(
    /[^A-Za-z0-9_.-]/g,
    "_"
  );

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeFilename}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
