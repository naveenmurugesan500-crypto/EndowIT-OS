"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission, requireAuth, requirePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { writeAuditLog } from "@/lib/auth/audit";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import {
  decryptSensitiveValue,
  encryptSensitiveValue,
  normalizeAadhaarNumber,
  normalizeIndianIfsc,
} from "@/lib/security/pii-crypto";
import { uuidSchema } from "@/lib/validations/common";
import {
  departmentSchema,
  designationSchema,
  employeeCreateSchema,
  employeeUpdateSchema,
  holidaySchema,
  workShiftSchema,
} from "@/modules/hr/validations";
import { maskPan } from "@/modules/hr/utils";
import {
  ALLOWED_EMPLOYEE_DOC_MIME_TYPES,
  EMPLOYEE_DOCS_BUCKET,
  MAX_EMPLOYEE_DOC_BYTES,
  revalidateHrPaths,
  sanitizeEmployeeDocFilename,
} from "@/modules/hr/shared";

const employeeDocMetaSchema = z.object({
  employeeId: uuidSchema,
  docType: z.enum([
    "offer_letter",
    "id_proof",
    "pan_card",
    "bank_passbook",
    "qualification",
    "experience_letter",
    "other",
  ]),
  title: z.string().trim().min(2, "Document title required").max(120),
});

/** Create or update an organizational department. */
export async function saveDepartmentAction(
  input: z.input<typeof departmentSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.organization.manage");
    const parsed = departmentSchema.parse(input);
    const supabase = await createClient();

    const payload = {
      code: parsed.code,
      name: parsed.name,
      description: parsed.description || null,
      is_active: parsed.isActive,
      created_by: actor.id,
    };

    const query = parsed.id
      ? supabase
          .from("departments")
          .update({
            name: parsed.name,
            description: parsed.description || null,
            is_active: parsed.isActive,
          })
          .eq("id", parsed.id)
          .select("id")
          .single()
      : supabase.from("departments").insert(payload).select("id").single();

    const { data, error } = await query;
    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to save department", "SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: parsed.id ? "update_department" : "create_department",
      entityType: "department",
      entityId: data.id,
      newData: { code: parsed.code, name: parsed.name },
    });

    revalidateHrPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Create or update an organizational designation/job role. */
export async function saveDesignationAction(
  input: z.input<typeof designationSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.organization.manage");
    const parsed = designationSchema.parse(input);
    const supabase = await createClient();

    const query = parsed.id
      ? supabase
          .from("designations")
          .update({
            title: parsed.title,
            department_id: parsed.departmentId || null,
            level_grade: parsed.levelGrade || null,
            is_active: parsed.isActive,
          })
          .eq("id", parsed.id)
          .select("id")
          .single()
      : supabase
          .from("designations")
          .insert({
            code: parsed.code,
            title: parsed.title,
            department_id: parsed.departmentId || null,
            level_grade: parsed.levelGrade || null,
            is_active: parsed.isActive,
            created_by: actor.id,
          })
          .select("id")
          .single();

    const { data, error } = await query;
    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to save designation", "SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: parsed.id ? "update_designation" : "create_designation",
      entityType: "designation",
      entityId: data.id,
      newData: { code: parsed.code, title: parsed.title },
    });

    revalidateHrPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Create or update a shift schedule template. */
export async function saveWorkShiftAction(
  input: z.input<typeof workShiftSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.organization.manage");
    const parsed = workShiftSchema.parse(input);
    const supabase = await createClient();

    const normalizedStart = parsed.startTime.length === 5 ? `${parsed.startTime}:00` : parsed.startTime;
    const normalizedEnd = parsed.endTime.length === 5 ? `${parsed.endTime}:00` : parsed.endTime;

    const query = parsed.id
      ? supabase
          .from("work_shifts")
          .update({
            name: parsed.name,
            start_time: normalizedStart,
            end_time: normalizedEnd,
            break_minutes: parsed.breakMinutes,
            grace_late_minutes: parsed.graceLateMinutes,
            early_exit_grace_minutes: parsed.earlyExitGraceMinutes,
            weekly_off_days: parsed.weeklyOffDays,
            is_active: parsed.isActive,
          })
          .eq("id", parsed.id)
          .select("id")
          .single()
      : supabase
          .from("work_shifts")
          .insert({
            code: parsed.code,
            name: parsed.name,
            start_time: normalizedStart,
            end_time: normalizedEnd,
            break_minutes: parsed.breakMinutes,
            grace_late_minutes: parsed.graceLateMinutes,
            early_exit_grace_minutes: parsed.earlyExitGraceMinutes,
            weekly_off_days: parsed.weeklyOffDays,
            is_active: parsed.isActive,
            created_by: actor.id,
          })
          .select("id")
          .single();

    const { data, error } = await query;
    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to save work shift", "SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: parsed.id ? "update_work_shift" : "create_work_shift",
      entityType: "work_shift",
      entityId: data.id,
      newData: { code: parsed.code, name: parsed.name },
    });

    revalidateHrPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Add an academy or branch holiday. */
export async function createHolidayAction(
  input: z.input<typeof holidaySchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("hr.organization.manage");
    const parsed = holidaySchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("hr_holidays")
      .insert({
        branch_id: parsed.branchId || null,
        holiday_date: parsed.holidayDate,
        name: parsed.name,
        is_optional: parsed.isOptional,
        created_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to add holiday", "CREATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "create_holiday",
      entityType: "hr_holiday",
      entityId: data.id,
      newData: { holiday_date: parsed.holidayDate, name: parsed.name },
    });

    revalidateHrPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Register a new employee record and provision annual leave quotas. */
export async function createEmployeeAction(
  input: z.input<typeof employeeCreateSchema>
): Promise<ActionResult<{ id: string; employeeCode: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.employees.manage", "hr:create"]);
    const parsed = employeeCreateSchema.parse(input);
    const phoneNorm = normalizeIndianPhone(parsed.phone);
    if (!phoneNorm) {
      throw new AppError("Enter a valid 10-digit Indian mobile number", "INVALID_PHONE", 400);
    }

    const supabase = await createClient();

    const [{ data: dept }, { data: desig }] = await Promise.all([
      supabase.from("departments").select("id, code, name").eq("id", parsed.departmentId).single(),
      supabase.from("designations").select("id, title").eq("id", parsed.designationId).single(),
    ]);

    if (!dept || !desig) {
      throw new AppError("Selected department or designation not found", "INVALID_REFERENCE", 400);
    }

    const cleanBankAcc = (parsed.bankAccountNumber ?? "").replace(/\s+/g, "");
    const bankLast4 = cleanBankAcc.length >= 4 ? cleanBankAcc.slice(-4) : null;
    const maskedPan = parsed.panNumber ? maskPan(parsed.panNumber, false) : null;
    const cleanAadhaar = parsed.aadhaarNumber
      ? normalizeAadhaarNumber(parsed.aadhaarNumber)
      : null;
    if (parsed.aadhaarNumber && !cleanAadhaar) {
      throw new AppError("Enter a valid 12-digit Aadhaar number", "INVALID_AADHAAR", 400);
    }
    const resolvedAadhaarLast4 = cleanAadhaar
      ? cleanAadhaar.slice(-4)
      : parsed.aadhaarLast4 || null;
    const normalizedIfsc = parsed.ifscCode ? normalizeIndianIfsc(parsed.ifscCode) : null;
    if (parsed.ifscCode && !normalizedIfsc) {
      throw new AppError("Enter a valid 11-character Indian IFSC code", "INVALID_IFSC", 400);
    }

    // Encrypt sensitive identity & bank numbers BEFORE inserting employee row so missing key never leaves partial data
    const aadhaarCipher = cleanAadhaar ? encryptSensitiveValue(cleanAadhaar) : null;
    const bankCipher = cleanBankAcc ? encryptSensitiveValue(cleanBankAcc) : null;

    const { data, error } = await supabase
      .from("employees")
      .insert({
        branch_id: parsed.branchId,
        profile_id: parsed.profileId || null,
        full_name: parsed.fullName,
        email: parsed.email || null,
        personal_email: parsed.personalEmail || null,
        phone: parsed.phone,
        phone_normalized: phoneNorm,
        date_of_birth: parsed.dateOfBirth || null,
        gender: parsed.gender || null,
        address: parsed.address || null,
        city: parsed.city || null,
        department: dept.code,
        department_id: dept.id,
        designation: desig.title,
        designation_id: desig.id,
        reporting_manager_id: parsed.reportingManagerId || null,
        shift_id: parsed.shiftId,
        joining_date: parsed.joiningDate,
        employment_type: parsed.employmentType,
        status: parsed.status,
        base_salary_inr: parsed.baseSalaryInr,
        emergency_contact_name: parsed.emergencyContactName || null,
        emergency_contact_phone: parsed.emergencyContactPhone || null,
        emergency_contact_relation: parsed.emergencyContactRelation || null,
        pan_masked: maskedPan,
        bank_account_last4: bankLast4,
        bank_name: parsed.bankName || null,
        ifsc_code: normalizedIfsc,
        uan_number: parsed.uanNumber || null,
        aadhaar_last4: resolvedAadhaarLast4,
        created_by: actor.id,
      })
      .select("id, employee_code")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to create employee", "CREATE_FAILED", 400);
    }

    if (aadhaarCipher || bankCipher) {
      const { error: piiErr } = await supabase.from("employee_sensitive_pii").upsert({
        employee_id: data.id,
        branch_id: parsed.branchId,
        aadhaar_encrypted: aadhaarCipher,
        bank_account_encrypted: bankCipher,
        updated_by: actor.id,
      });
      if (piiErr) {
        throw new AppError(piiErr.message, "PII_SAVE_FAILED", 400);
      }
    }

    await supabase.rpc("provision_employee_leave_balances", { p_employee_id: data.id });

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "create_employee",
      entityType: "employee",
      entityId: data.id,
      newData: {
        employee_code: data.employee_code,
        full_name: parsed.fullName,
        branch_id: parsed.branchId,
        department: dept.code,
      },
    });

    revalidateHrPaths(data.id);
    return { ok: true, data: { id: data.id, employeeCode: data.employee_code } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Update an existing employee's details with branch RLS verification. */
export async function updateEmployeeAction(
  input: z.input<typeof employeeUpdateSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.employees.manage", "hr:update"]);
    const parsed = employeeUpdateSchema.parse(input);
    const phoneNorm = normalizeIndianPhone(parsed.phone);
    if (!phoneNorm) {
      throw new AppError("Enter a valid 10-digit Indian mobile number", "INVALID_PHONE", 400);
    }

    const supabase = await createClient();
    const [{ data: existing }, { data: dept }, { data: desig }] = await Promise.all([
      supabase
        .from("employees")
        .select("id, status, pan_masked, bank_account_last4")
        .eq("id", parsed.id)
        .single(),
      supabase.from("departments").select("id, code").eq("id", parsed.departmentId).single(),
      supabase.from("designations").select("id, title").eq("id", parsed.designationId).single(),
    ]);

    if (!existing) {
      throw new AppError("Employee not found or branch access denied", "NOT_FOUND", 404);
    }
    if (!dept || !desig) {
      throw new AppError("Selected department or designation not found", "INVALID_REFERENCE", 400);
    }

    const cleanBankAcc = (parsed.bankAccountNumber ?? "").replace(/\s+/g, "");
    const bankLast4 =
      cleanBankAcc.length >= 4 ? cleanBankAcc.slice(-4) : existing.bank_account_last4;
    const maskedPan = parsed.panNumber
      ? maskPan(parsed.panNumber, false)
      : existing.pan_masked;
    const cleanAadhaar = parsed.aadhaarNumber
      ? normalizeAadhaarNumber(parsed.aadhaarNumber)
      : null;
    if (parsed.aadhaarNumber && !cleanAadhaar) {
      throw new AppError("Enter a valid 12-digit Aadhaar number", "INVALID_AADHAAR", 400);
    }
    const normalizedIfsc = parsed.ifscCode ? normalizeIndianIfsc(parsed.ifscCode) : null;
    if (parsed.ifscCode && !normalizedIfsc) {
      throw new AppError("Enter a valid 11-character Indian IFSC code", "INVALID_IFSC", 400);
    }

    const updatePayload: Record<string, unknown> = {
      branch_id: parsed.branchId,
      profile_id: parsed.profileId || null,
      full_name: parsed.fullName,
      email: parsed.email || null,
      personal_email: parsed.personalEmail || null,
      phone: parsed.phone,
      phone_normalized: phoneNorm,
      date_of_birth: parsed.dateOfBirth || null,
      gender: parsed.gender || null,
      address: parsed.address || null,
      city: parsed.city || null,
      department: dept.code,
      department_id: dept.id,
      designation: desig.title,
      designation_id: desig.id,
      reporting_manager_id: parsed.reportingManagerId || null,
      shift_id: parsed.shiftId,
      joining_date: parsed.joiningDate,
      exit_date: parsed.exitDate || null,
      employment_type: parsed.employmentType,
      status: parsed.status,
      base_salary_inr: parsed.baseSalaryInr,
      emergency_contact_name: parsed.emergencyContactName || null,
      emergency_contact_phone: parsed.emergencyContactPhone || null,
      emergency_contact_relation: parsed.emergencyContactRelation || null,
      pan_masked: maskedPan,
      bank_account_last4: bankLast4,
      bank_name: parsed.bankName || null,
      ifsc_code: normalizedIfsc,
      uan_number: parsed.uanNumber || null,
    };
    if (cleanAadhaar) {
      updatePayload.aadhaar_last4 = cleanAadhaar.slice(-4);
    } else if (parsed.aadhaarLast4) {
      updatePayload.aadhaar_last4 = parsed.aadhaarLast4;
    }

    const { error } = await supabase
      .from("employees")
      .update(updatePayload)
      .eq("id", parsed.id);

    if (error) {
      throw new AppError(error.message, "UPDATE_FAILED", 400);
    }

    if (cleanAadhaar || cleanBankAcc) {
      const { data: existingPii } = await supabase
        .from("employee_sensitive_pii")
        .select("aadhaar_encrypted, bank_account_encrypted")
        .eq("employee_id", parsed.id)
        .maybeSingle();

      const { error: piiErr } = await supabase.from("employee_sensitive_pii").upsert({
        employee_id: parsed.id,
        branch_id: parsed.branchId,
        aadhaar_encrypted: cleanAadhaar
          ? encryptSensitiveValue(cleanAadhaar)
          : (existingPii?.aadhaar_encrypted ?? null),
        bank_account_encrypted: cleanBankAcc
          ? encryptSensitiveValue(cleanBankAcc)
          : (existingPii?.bank_account_encrypted ?? null),
        updated_by: actor.id,
      });
      if (piiErr) {
        throw new AppError(piiErr.message, "PII_SAVE_FAILED", 400);
      }
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "update_employee",
      entityType: "employee",
      entityId: parsed.id,
      oldData: { status: existing.status },
      newData: {
        status: parsed.status,
        full_name: parsed.fullName,
        updated_sensitive_fields: [
          ...(cleanAadhaar ? ["aadhaar"] : []),
          ...(cleanBankAcc ? ["bank_account"] : []),
          ...(parsed.personalEmail ? ["personal_email"] : []),
        ],
      },
    });

    revalidateHrPaths(parsed.id);
    return { ok: true, data: { id: parsed.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Upload a private employee document into `employee-documents` Storage bucket. */
export async function uploadEmployeeDocumentAction(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.employees.manage", "hr:create"]);
    const rawEmployeeId = formData.get("employeeId");
    const rawDocType = formData.get("docType");
    const rawTitle = formData.get("title");
    const file = formData.get("file");

    const parsed = employeeDocMetaSchema.parse({
      employeeId: typeof rawEmployeeId === "string" ? rawEmployeeId : "",
      docType: typeof rawDocType === "string" ? rawDocType : "other",
      title: typeof rawTitle === "string" ? rawTitle : "",
    });

    if (!(file instanceof File) || file.size <= 0) {
      throw new AppError("Select a valid document file to upload", "INVALID_FILE", 400);
    }
    if (file.size > MAX_EMPLOYEE_DOC_BYTES) {
      throw new AppError("File size must not exceed 10 MB", "FILE_TOO_LARGE", 400);
    }
    if (
      !ALLOWED_EMPLOYEE_DOC_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_EMPLOYEE_DOC_MIME_TYPES)[number]
      )
    ) {
      throw new AppError(
        "Unsupported file type. Upload PDF, JPEG, PNG, or WEBP only.",
        "UNSUPPORTED_MIME_TYPE",
        400
      );
    }

    const supabase = await createClient();
    const { data: employee, error: empErr } = await supabase
      .from("employees")
      .select("id, branch_id")
      .eq("id", parsed.employeeId)
      .single();

    if (empErr || !employee) {
      throw new AppError("Employee not found or branch access denied", "FORBIDDEN", 403);
    }

    const objectPath = `${parsed.employeeId}/${crypto.randomUUID()}-${sanitizeEmployeeDocFilename(file.name)}`;
    const fileBytes = new Uint8Array(await file.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from(EMPLOYEE_DOCS_BUCKET)
      .upload(objectPath, fileBytes, { contentType: file.type, upsert: false });

    if (uploadErr) {
      throw new AppError(`Storage upload denied: ${uploadErr.message}`, "UPLOAD_FAILED", 403);
    }

    const { data: docRow, error: dbErr } = await supabase
      .from("employee_documents")
      .insert({
        employee_id: parsed.employeeId,
        branch_id: employee.branch_id,
        doc_type: parsed.docType,
        title: parsed.title,
        storage_path: objectPath,
        mime_type: file.type,
        file_size_bytes: file.size,
        uploaded_by: actor.id,
      })
      .select("id")
      .single();

    if (dbErr || !docRow) {
      await supabase.storage.from(EMPLOYEE_DOCS_BUCKET).remove([objectPath]);
      throw new AppError(dbErr?.message ?? "Failed to record employee document", "SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "upload_employee_document",
      entityType: "employee_document",
      entityId: docRow.id,
      newData: { employee_id: parsed.employeeId, doc_type: parsed.docType, title: parsed.title },
    });

    revalidateHrPaths(parsed.employeeId);
    return { ok: true, data: { id: docRow.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Delete an employee document metadata row and private storage object. */
export async function deleteEmployeeDocumentAction(input: {
  docId: string;
  employeeId: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["hr.employees.manage", "hr:delete"]);
    const docId = uuidSchema.parse(input.docId);
    const employeeId = uuidSchema.parse(input.employeeId);
    const supabase = await createClient();

    const { data: doc, error: fetchErr } = await supabase
      .from("employee_documents")
      .select("id, title, storage_path")
      .eq("id", docId)
      .eq("employee_id", employeeId)
      .single();

    if (fetchErr || !doc) {
      throw new AppError("Document not found or branch access denied", "NOT_FOUND", 404);
    }

    await supabase.storage.from(EMPLOYEE_DOCS_BUCKET).remove([doc.storage_path]);
    const { error: delErr } = await supabase.from("employee_documents").delete().eq("id", docId);
    if (delErr) {
      throw new AppError(delErr.message, "DELETE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "delete_employee_document",
      entityType: "employee_document",
      entityId: docId,
      oldData: { title: doc.title },
    });

    revalidateHrPaths(employeeId);
    return { ok: true, data: { id: docId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Decrypt and reveal an employee's full Aadhaar & bank account exclusively for authorized HR personnel or self, with mandatory audit log. */
export async function revealEmployeeSensitivePiiAction(input: {
  employeeId: string;
}): Promise<
  ActionResult<{
    aadhaarFormatted: string | null;
    bankAccountNumber: string | null;
  }>
> {
  try {
    const actor = await requireAuth();
    const employeeId = uuidSchema.parse(input.employeeId);
    const supabase = await createClient();

    const { data: emp, error: empErr } = await supabase
      .from("employees")
      .select("id, profile_id, branch_id")
      .eq("id", employeeId)
      .single();

    if (empErr || !emp) {
      throw new AppError("Employee not found or branch access denied", "NOT_FOUND", 404);
    }

    const isSelf = emp.profile_id === actor.id;
    if (!isSelf && !hasPermission(actor, "hr.employees.sensitive")) {
      throw new AppError(
        "Insufficient permissions: hr.employees.sensitive required to view decrypted identity/bank data",
        "FORBIDDEN",
        403
      );
    }

    const { data: pii, error: piiErr } = await supabase
      .from("employee_sensitive_pii")
      .select("aadhaar_encrypted, bank_account_encrypted")
      .eq("employee_id", employeeId)
      .maybeSingle();

    if (piiErr) {
      throw new AppError(piiErr.message, "PII_READ_FAILED", 403);
    }

    const rawAadhaar = decryptSensitiveValue(pii?.aadhaar_encrypted);
    const bankAccountNumber = decryptSensitiveValue(pii?.bank_account_encrypted);
    const aadhaarFormatted = rawAadhaar
      ? `${rawAadhaar.slice(0, 4)}-${rawAadhaar.slice(4, 8)}-${rawAadhaar.slice(8, 12)}`
      : null;

    await writeAuditLog({
      actorId: actor.id,
      module: "hr",
      action: "reveal_sensitive_pii",
      entityType: "employee",
      entityId: employeeId,
      newData: {
        revealed_aadhaar: Boolean(aadhaarFormatted),
        revealed_bank_account: Boolean(bankAccountNumber),
        access_mode: isSelf ? "self" : "hr_sensitive",
      },
    });

    return {
      ok: true,
      data: {
        aadhaarFormatted,
        bankAccountNumber,
      },
    };
  } catch (error) {
    return toActionError(error);
  }
}
