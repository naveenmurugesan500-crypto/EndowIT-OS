import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAnyPermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";

const STUDENT_DOCS_BUCKET = "student-documents";
const SIGNED_URL_EXPIRY_SECONDS = 60;

/**
 * Authorized student document download handler.
 * Enforces session, RBAC, student ownership, branch-level RLS, and 60s signed URL expiry.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  try {
    const actor = await requireAnyPermission(["academics.students.view", "students:read"]);
    const params = await context.params;
    const studentId = uuidSchema.parse(params.id);
    const docId = uuidSchema.parse(params.docId);

    const supabase = await createClient();

    const { data: doc, error } = await supabase
      .from("student_documents")
      .select("id, student_id, title, storage_path, mime_type")
      .eq("id", docId)
      .eq("student_id", studentId)
      .single();

    if (error || !doc) {
      return NextResponse.json(
        { error: "Document not found or branch access denied", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    const download = request.nextUrl.searchParams.get("download") === "1";
    const { data: signed, error: signErr } = await supabase.storage
      .from(STUDENT_DOCS_BUCKET)
      .createSignedUrl(doc.storage_path, SIGNED_URL_EXPIRY_SECONDS, {
        download: download ? doc.title : undefined,
      });

    if (signErr || !signed?.signedUrl) {
      return NextResponse.json(
        { error: signErr?.message ?? "Unauthorized storage access", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "academics",
      action: "access_student_document_route",
      entityType: "student_document",
      entityId: docId,
      newData: { student_id: studentId, expires_in: SIGNED_URL_EXPIRY_SECONDS },
    });

    if (request.nextUrl.searchParams.get("mode") === "json") {
      return NextResponse.json(
        { url: signed.signedUrl, expiresInSeconds: SIGNED_URL_EXPIRY_SECONDS },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.redirect(signed.signedUrl, {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode }
      );
    }
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
