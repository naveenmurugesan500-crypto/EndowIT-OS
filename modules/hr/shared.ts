import { revalidatePath } from "next/cache";

export const EMPLOYEE_DOCS_BUCKET = "employee-documents";
export const MAX_EMPLOYEE_DOC_BYTES = 10 * 1024 * 1024;
export const ALLOWED_EMPLOYEE_DOC_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

/** Sanitize a storage object filename to safe alphanumeric/dot/dash/underscore characters. */
export function sanitizeEmployeeDocFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? "document";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  return cleaned.slice(0, 80) || "document";
}

/** Revalidate all Milestone 5 HR & Payroll routes after state transitions. */
export function revalidateHrPaths(employeeId?: string) {
  revalidatePath("/hr");
  revalidatePath("/hr/organization");
  revalidatePath("/hr/employees");
  if (employeeId) {
    revalidatePath(`/hr/employees/${employeeId}`);
  }
  revalidatePath("/hr/shifts");
  revalidatePath("/hr/attendance");
  revalidatePath("/hr/leave");
  revalidatePath("/hr/salary");
  revalidatePath("/hr/payroll");
  revalidatePath("/hr/payslips");
  revalidatePath("/hr/reimbursements");
  revalidatePath("/hr/performance");
  revalidatePath("/hr/analytics");
  revalidatePath("/finance");
  revalidatePath("/finance/journals");
  revalidatePath("/finance/ledger");
  revalidatePath("/finance/banking");
  revalidatePath("/finance/reports");
  revalidatePath("/dashboard");
}
