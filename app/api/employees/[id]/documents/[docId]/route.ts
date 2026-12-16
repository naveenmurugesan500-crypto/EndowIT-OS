import { NextRequest, NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/auth/audit";
import { requireAuth } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import { EMPLOYEE_DOCS_BUCKET } from "@/modules/hr/shared";

const SIGNED_URL_EXPIRY_SECONDS = 60;

/**
 * Authorized private employee document download endpoint.
 * Enforces Supabase Auth, PostgreSQL RLS (`employee_documents` + `storage.objects`), and 60s signed URLs.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  try {
    const actor = await requireAuth();
    const params = await context.params;
    const employeeId = uuidSchema.parse(params.id);
    const docId = uuidSchema.parse(params.docId);

    const supabase = await createClient();

    const { data: doc, error } = await supabase
      .from("employee_documents")
      .select("id, employee_id, title, storage_path, mime_type")
      .eq("id", docId)
      .eq("employee_id", employeeId)
      .single();

    if (error || !doc) {
      return NextResponse.json(
        { error: "Employee document not found or access denied", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    const download = request.nextUrl.searchParams.get("download") === "1";
    const { data: signed, error: signErr } = await supabase.storage
      .from(EMPLOYEE_DOCS_BUCKET)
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
      module: "hr",
      action: "access_employee_document",
      entityType: "employee_document",
      entityId: docId,
      newData: { employee_id: employeeId, expires_in: SIGNED_URL_EXPIRY_SECONDS },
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
