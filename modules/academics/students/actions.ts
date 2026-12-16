"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import {
  addStudentNoteSchema,
  ALLOWED_STUDENT_DOC_MIME_TYPES,
  createStudentSchema,
  MAX_STUDENT_DOC_BYTES,
  sanitizeStorageFilename,
  studentDocumentMetaSchema,
  updateStudentSchema,
  type CreateStudentInput,
  type UpdateStudentInput,
} from "./schemas";
import { uuidSchema } from "@/lib/validations/common";

const STUDENT_DOCS_BUCKET = "student-documents";
const SIGNED_URL_EXPIRY_SECONDS = 60;

function revalidateStudentPaths(studentId?: string) {
  revalidatePath("/students");
  if (studentId) {
    revalidatePath(`/students/${studentId}`);
  }
  revalidatePath("/enrollments");
  revalidatePath("/academics");
}

/** Register a new student manually while preventing duplicate lead conversion or duplicate active mobile. */
export async function registerStudentAction(
  input: CreateStudentInput
): Promise<ActionResult<{ id: string; studentCode: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.students.manage", "students:create"]);
    const parsed = createStudentSchema.parse(input);
    const supabase = await createClient();

    const normalizedPhone = normalizeIndianPhone(parsed.phone);

    if (parsed.leadId) {
      const { data: existingByLead } = await supabase
        .from("students")
        .select("id, student_code")
        .eq("lead_id", parsed.leadId)
        .maybeSingle();

      if (existingByLead) {
        throw new AppError(
          `Lead is already linked to student ${existingByLead.student_code}.`,
          "DUPLICATE_LEAD_STUDENT",
          409
        );
      }
    }

    if (normalizedPhone) {
      const { data: dupPhone } = await supabase
        .from("students")
        .select("id, student_code, full_name")
        .eq("phone_normalized", normalizedPhone)
        .maybeSingle();

      if (dupPhone) {
        throw new AppError(
          `A student (${dupPhone.student_code} — ${dupPhone.full_name}) already exists with phone ${normalizedPhone}.`,
          "DUPLICATE_PHONE",
          409
        );
      }
    }

    const effectiveBranchId =
      parsed.branchId ?? (actor.canAccessAllBranches ? null : actor.branchId ?? null);

    const { data, error } = await supabase
      .from("students")
      .insert({
        full_name: parsed.fullName,
        phone: parsed.phone,
        email: parsed.email,
        alternate_phone: parsed.alternatePhone,
        date_of_birth: parsed.dateOfBirth,
        gender: parsed.gender,
        guardian_name: parsed.guardianName,
        guardian_phone: parsed.guardianPhone,
        address: parsed.address,
        city: parsed.city,
        highest_qualification: parsed.highestQualification,
        education_institution: parsed.educationInstitution,
        passing_year: parsed.passingYear,
        branch_id: effectiveBranchId,
        lead_id: parsed.leadId,
        status: parsed.status,
        notes: parsed.notes,
        created_by: actor.id,
      })
      .select("id, student_code")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to register student", "CREATE_FAILED", 400);
    }

    await supabase.from("student_activities").insert({
      student_id: data.id,
      actor_id: actor.id,
      activity_type: parsed.leadId ? "converted_from_lead" : "registered",
      summary: parsed.leadId
        ? `Student ${data.student_code} linked to CRM lead`
        : `Registered student ${data.student_code}`,
      metadata: {
        phone_normalized: normalizedPhone,
        lead_id: parsed.leadId,
      },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "register_student",
      entityType: "student",
      entityId: data.id,
      newData: {
        student_code: data.student_code,
        full_name: parsed.fullName,
        phone_normalized: normalizedPhone,
      },
    });

    revalidateStudentPaths(data.id);
    return { ok: true, data: { id: data.id, studentCode: data.student_code } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Update an existing student profile and log status transitions. */
export async function updateStudentAction(
  input: UpdateStudentInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.students.manage", "students:update"]);
    const parsed = updateStudentSchema.parse(input);
    const supabase = await createClient();

    const { data: existing, error: fetchErr } = await supabase
      .from("students")
      .select("id, full_name, status, branch_id, phone_normalized")
      .eq("id", parsed.studentId)
      .single();

    if (fetchErr || !existing) {
      throw new AppError("Student not found or branch access denied", "NOT_FOUND", 404);
    }

    const { error } = await supabase
      .from("students")
      .update({
        full_name: parsed.fullName,
        phone: parsed.phone,
        email: parsed.email,
        alternate_phone: parsed.alternatePhone,
        date_of_birth: parsed.dateOfBirth,
        gender: parsed.gender,
        guardian_name: parsed.guardianName,
        guardian_phone: parsed.guardianPhone,
        address: parsed.address,
        city: parsed.city,
        highest_qualification: parsed.highestQualification,
        education_institution: parsed.educationInstitution,
        passing_year: parsed.passingYear,
        branch_id: parsed.branchId ?? existing.branch_id,
        status: parsed.status,
        notes: parsed.notes,
      })
      .eq("id", parsed.studentId);

    if (error) {
      throw new AppError(error.message, "UPDATE_FAILED", 400);
    }

    const statusChanged = existing.status !== parsed.status;
    await supabase.from("student_activities").insert({
      student_id: parsed.studentId,
      actor_id: actor.id,
      activity_type: statusChanged ? "status_change" : "updated",
      summary: statusChanged
        ? `Status updated from ${existing.status} to ${parsed.status}`
        : "Updated student profile details",
      metadata: statusChanged
        ? { old_status: existing.status, new_status: parsed.status }
        : {},
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "update_student",
      entityType: "student",
      entityId: parsed.studentId,
      oldData: { full_name: existing.full_name, status: existing.status },
      newData: { full_name: parsed.fullName, status: parsed.status },
    });

    revalidateStudentPaths(parsed.studentId);
    return { ok: true, data: { id: parsed.studentId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Record an internal activity note on a student's timeline. */
export async function addStudentNoteAction(input: {
  studentId: string;
  summary: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.students.manage", "students:update"]);
    const parsed = addStudentNoteSchema.parse(input);
    const supabase = await createClient();

    const { data: student } = await supabase
      .from("students")
      .select("id")
      .eq("id", parsed.studentId)
      .single();

    if (!student) {
      throw new AppError("Student not found or branch access denied", "NOT_FOUND", 404);
    }

    const { data, error } = await supabase
      .from("student_activities")
      .insert({
        student_id: parsed.studentId,
        actor_id: actor.id,
        activity_type: "note",
        summary: parsed.summary,
      })
      .select("id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to save note", "CREATE_FAILED", 400);
    }

    revalidateStudentPaths(parsed.studentId);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/**
 * Upload a student document to the private `student-documents` Supabase Storage bucket
 * under `<student_id>/<uuid>-<sanitized_filename>` using the authenticated user's RLS session.
 */
export async function uploadStudentDocumentAction(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["academics.students.manage", "students:create"]);
    const rawStudentId = formData.get("studentId");
    const rawDocType = formData.get("documentType");
    const rawTitle = formData.get("title");
    const file = formData.get("file");

    const parsed = studentDocumentMetaSchema.parse({
      studentId: typeof rawStudentId === "string" ? rawStudentId : "",
      documentType: typeof rawDocType === "string" ? rawDocType : "other",
      title: typeof rawTitle === "string" ? rawTitle : "",
    });

    if (!(file instanceof File) || file.size <= 0) {
      throw new AppError("Select a valid document file to upload", "INVALID_FILE", 400);
    }

    if (file.size > MAX_STUDENT_DOC_BYTES) {
      throw new AppError("File size must not exceed 10 MB", "FILE_TOO_LARGE", 400);
    }

    if (
      !ALLOWED_STUDENT_DOC_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_STUDENT_DOC_MIME_TYPES)[number]
      )
    ) {
      throw new AppError(
        "Unsupported file type. Upload PDF, JPEG, PNG, or WEBP only.",
        "UNSUPPORTED_MIME_TYPE",
        400
      );
    }

    const supabase = await createClient();

    // Verify student exists and user holds branch access via RLS
    const { data: student, error: studentErr } = await supabase
      .from("students")
      .select("id")
      .eq("id", parsed.studentId)
      .single();

    if (studentErr || !student) {
      throw new AppError("Student not found or branch access denied", "FORBIDDEN", 403);
    }

    const objectPath = `${parsed.studentId}/${crypto.randomUUID()}-${sanitizeStorageFilename(file.name)}`;
    const fileBytes = new Uint8Array(await file.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from(STUDENT_DOCS_BUCKET)
      .upload(objectPath, fileBytes, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      throw new AppError(`Storage upload denied: ${uploadErr.message}`, "UPLOAD_FAILED", 403);
    }

    const { data: docRow, error: dbErr } = await supabase
      .from("student_documents")
      .insert({
        student_id: parsed.studentId,
        document_type: parsed.documentType,
        title: parsed.title,
        storage_path: objectPath,
        mime_type: file.type,
        file_size_bytes: file.size,
        uploaded_by: actor.id,
      })
      .select("id")
      .single();

    if (dbErr || !docRow) {
      await supabase.storage.from(STUDENT_DOCS_BUCKET).remove([objectPath]);
      throw new AppError(dbErr?.message ?? "Failed to record document metadata", "CREATE_FAILED", 400);
    }

    await supabase.from("student_activities").insert({
      student_id: parsed.studentId,
      actor_id: actor.id,
      activity_type: "document_uploaded",
      summary: `Uploaded ${parsed.documentType.replace("_", " ")}: ${parsed.title}`,
      metadata: { document_id: docRow.id, document_type: parsed.documentType },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "upload_student_document",
      entityType: "student_document",
      entityId: docRow.id,
      newData: { student_id: parsed.studentId, title: parsed.title, mime_type: file.type },
    });

    revalidateStudentPaths(parsed.studentId);
    return { ok: true, data: { id: docRow.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Generate a short-lived (60s) signed URL for an authorized user within the student's branch. */
export async function getStudentDocumentSignedUrlAction(input: {
  studentId: string;
  documentId: string;
}): Promise<ActionResult<{ url: string; expiresInSeconds: number }>> {
  try {
    const actor = await requireAnyPermission(["academics.students.view", "students:read"]);
    const studentId = uuidSchema.parse(input.studentId);
    const documentId = uuidSchema.parse(input.documentId);
    const supabase = await createClient();

    const { data: doc, error } = await supabase
      .from("student_documents")
      .select("id, student_id, storage_path")
      .eq("id", documentId)
      .eq("student_id", studentId)
      .single();

    if (error || !doc) {
      throw new AppError("Document not found or branch access denied", "NOT_FOUND", 404);
    }

    const { data: signed, error: signErr } = await supabase.storage
      .from(STUDENT_DOCS_BUCKET)
      .createSignedUrl(doc.storage_path, SIGNED_URL_EXPIRY_SECONDS);

    if (signErr || !signed?.signedUrl) {
      throw new AppError(signErr?.message ?? "Failed to issue signed URL", "SIGN_URL_FAILED", 403);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "download_student_document",
      entityType: "student_document",
      entityId: documentId,
      newData: { student_id: studentId, expires_in: SIGNED_URL_EXPIRY_SECONDS },
    });

    return {
      ok: true,
      data: { url: signed.signedUrl, expiresInSeconds: SIGNED_URL_EXPIRY_SECONDS },
    };
  } catch (error) {
    return toActionError(error);
  }
}

/** Delete a student document metadata record and private storage object. */
export async function deleteStudentDocumentAction(input: {
  studentId: string;
  documentId: string;
}): Promise<ActionResult<{ deleted: true }>> {
  try {
    const actor = await requireAnyPermission(["academics.students.manage", "students:delete"]);
    const studentId = uuidSchema.parse(input.studentId);
    const documentId = uuidSchema.parse(input.documentId);
    const supabase = await createClient();

    const { data: doc, error: fetchErr } = await supabase
      .from("student_documents")
      .select("id, title, storage_path")
      .eq("id", documentId)
      .eq("student_id", studentId)
      .single();

    if (fetchErr || !doc) {
      throw new AppError("Document not found or access denied", "NOT_FOUND", 404);
    }

    const { error: delErr } = await supabase
      .from("student_documents")
      .delete()
      .eq("id", documentId)
      .eq("student_id", studentId);

    if (delErr) {
      throw new AppError(delErr.message, "DELETE_FAILED", 400);
    }

    await supabase.storage.from(STUDENT_DOCS_BUCKET).remove([doc.storage_path]);

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "delete_student_document",
      entityType: "student_document",
      entityId: documentId,
      oldData: { student_id: studentId, title: doc.title },
    });

    revalidateStudentPaths(studentId);
    return { ok: true, data: { deleted: true } };
  } catch (error) {
    return toActionError(error);
  }
}
