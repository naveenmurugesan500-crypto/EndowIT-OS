"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAnyPermission, requireAuth, requirePermission } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/rbac";
import { writeAuditLog } from "@/lib/auth/audit";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { uuidSchema } from "@/lib/validations/common";
import {
  assetAssignSchema,
  assetCategorySchema,
  assetMaintenanceScheduleSchema,
  assetMaintenanceTransitionSchema,
  assetReturnSchema,
  assetTransferRequestSchema,
  assetUpsertSchema,
  postAssetFinanceSchema,
} from "@/modules/assets/validations";
import {
  ALLOWED_ASSET_DOC_MIME_TYPES,
  ASSET_DOCS_BUCKET,
  MAX_ASSET_DOC_BYTES,
  revalidateAssetPaths,
  sanitizeAssetDocFilename,
} from "@/modules/assets/shared";

const assetDocMetaSchema = z.object({
  assetId: uuidSchema,
  maintenanceId: uuidSchema.optional().nullable(),
  docType: z.enum([
    "asset_image",
    "purchase_invoice",
    "warranty_card",
    "maintenance_invoice",
    "handover_form",
    "other",
  ]),
  title: z.string().trim().min(2, "Document title required").max(120),
});

/** Create or update an asset category in Asset Settings. */
export async function saveAssetCategoryAction(
  input: z.input<typeof assetCategorySchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("assets.settings.manage");
    const parsed = assetCategorySchema.parse(input);
    const supabase = await createClient();

    const query = parsed.id
      ? supabase
          .from("asset_categories")
          .update({
            name: parsed.name,
            description: parsed.description || null,
            is_individual_tracked: parsed.isIndividualTracked,
            default_warranty_months: parsed.defaultWarrantyMonths,
            is_active: parsed.isActive,
          })
          .eq("id", parsed.id)
          .select("id")
          .single()
      : supabase
          .from("asset_categories")
          .insert({
            code: parsed.code,
            name: parsed.name,
            description: parsed.description || null,
            is_individual_tracked: parsed.isIndividualTracked,
            default_warranty_months: parsed.defaultWarrantyMonths,
            is_active: parsed.isActive,
            created_by: actor.id,
          })
          .select("id")
          .single();

    const { data, error } = await query;
    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to save asset category", "SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: parsed.id ? "update_asset_category" : "create_asset_category",
      entityType: "asset_category",
      entityId: data.id,
      newData: { code: parsed.code, name: parsed.name },
    });

    revalidateAssetPaths();
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Register a new asset with automatic unique AST-YYYY-XXXX code generation. */
export async function createAssetAction(
  input: z.input<typeof assetUpsertSchema>
): Promise<ActionResult<{ id: string; assetCode: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.register.create", "inventory:create"]);
    const parsed = assetUpsertSchema.parse(input);
    const supabase = await createClient();

    const [{ data: cat }, vendorRes] = await Promise.all([
      supabase.from("asset_categories").select("id, code, name").eq("id", parsed.categoryId).single(),
      parsed.vendorId
        ? supabase.from("vendors").select("name").eq("id", parsed.vendorId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (!cat) {
      throw new AppError("Selected asset category not found", "INVALID_CATEGORY", 400);
    }

    const vendorName = parsed.vendorName || vendorRes.data?.name || null;

    const { data, error } = await supabase
      .from("assets")
      .insert({
        name: parsed.assetName,
        asset_name: parsed.assetName,
        category: cat.code,
        category_id: cat.id,
        brand: parsed.brand || null,
        model: parsed.model || null,
        serial_number: parsed.serialNumber || null,
        purchase_date: parsed.purchaseDate || null,
        purchase_cost_inr: parsed.purchaseCostInr,
        vendor_id: parsed.vendorId || null,
        vendor_name: vendorName,
        warranty_start_date: parsed.warrantyStartDate || null,
        warranty_end_date: parsed.warrantyEndDate || null,
        warranty_expiry: parsed.warrantyEndDate || null,
        warranty_provider: parsed.warrantyProvider || null,
        warranty_reference_no: parsed.warrantyReferenceNo || null,
        branch_id: parsed.branchId,
        department_id: parsed.departmentId || null,
        location: parsed.location || null,
        condition: parsed.condition,
        status: parsed.status === "assigned" ? "available" : parsed.status,
        finance_already_recorded: parsed.financeAlreadyRecorded,
        notes: parsed.notes || null,
        created_by: actor.id,
      })
      .select("id, asset_code, asset_tag")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to create asset", "CREATE_FAILED", 400);
    }

    const finalCode = data.asset_code ?? data.asset_tag;
    await supabase.from("asset_activity_logs").insert({
      asset_id: data.id,
      branch_id: parsed.branchId,
      actor_id: actor.id,
      activity_type: "registered",
      summary: `Registered ${finalCode} — ${parsed.assetName} (${cat.name})`,
      metadata: { purchase_cost_inr: parsed.purchaseCostInr },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "create_asset",
      entityType: "asset",
      entityId: data.id,
      newData: { asset_code: finalCode, asset_name: parsed.assetName, branch_id: parsed.branchId },
    });

    revalidateAssetPaths(data.id);
    return { ok: true, data: { id: data.id, assetCode: finalCode } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Edit an existing asset's metadata, serial number, warranty dates, and location. */
export async function updateAssetAction(
  input: z.input<typeof assetUpsertSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.register.edit", "inventory:update"]);
    const parsed = assetUpsertSchema.parse(input);
    if (!parsed.id) throw new AppError("Asset ID is required", "INVALID_INPUT", 400);
    const supabase = await createClient();

    const [{ data: existing }, { data: cat }, vendorRes] = await Promise.all([
      supabase.from("assets").select("id, status, branch_id").eq("id", parsed.id).single(),
      supabase.from("asset_categories").select("id, code").eq("id", parsed.categoryId).single(),
      parsed.vendorId
        ? supabase.from("vendors").select("name").eq("id", parsed.vendorId).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    if (!existing) throw new AppError("Asset not found or branch access denied", "NOT_FOUND", 404);
    if (!cat) throw new AppError("Selected asset category not found", "INVALID_CATEGORY", 400);

    const vendorName = parsed.vendorName || vendorRes.data?.name || null;

    const { error } = await supabase
      .from("assets")
      .update({
        name: parsed.assetName,
        asset_name: parsed.assetName,
        category: cat.code,
        category_id: cat.id,
        brand: parsed.brand || null,
        model: parsed.model || null,
        serial_number: parsed.serialNumber || null,
        purchase_date: parsed.purchaseDate || null,
        purchase_cost_inr: parsed.purchaseCostInr,
        vendor_id: parsed.vendorId || null,
        vendor_name: vendorName,
        warranty_start_date: parsed.warrantyStartDate || null,
        warranty_end_date: parsed.warrantyEndDate || null,
        warranty_expiry: parsed.warrantyEndDate || null,
        warranty_provider: parsed.warrantyProvider || null,
        warranty_reference_no: parsed.warrantyReferenceNo || null,
        branch_id: parsed.branchId,
        department_id: parsed.departmentId || null,
        location: parsed.location || null,
        condition: parsed.condition,
        finance_already_recorded: parsed.financeAlreadyRecorded,
        notes: parsed.notes || null,
      })
      .eq("id", parsed.id);

    if (error) throw new AppError(error.message, "UPDATE_FAILED", 400);

    await supabase.from("asset_activity_logs").insert({
      asset_id: parsed.id,
      branch_id: parsed.branchId,
      actor_id: actor.id,
      activity_type: "updated",
      summary: `Updated metadata for ${parsed.assetName}`,
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "update_asset",
      entityType: "asset",
      entityId: parsed.id,
      newData: { asset_name: parsed.assetName, condition: parsed.condition },
    });

    revalidateAssetPaths(parsed.id);
    return { ok: true, data: { id: parsed.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Retire or archive an unassigned asset. */
export async function archiveOrRetireAssetAction(input: {
  assetId: string;
  mode: "retire" | "archive" | "restore";
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.register.archive", "inventory:delete"]);
    const assetId = uuidSchema.parse(input.assetId);
    const mode = z.enum(["retire", "archive", "restore"]).parse(input.mode);
    const supabase = await createClient();

    const { data: asset, error: fetchErr } = await supabase
      .from("assets")
      .select("id, branch_id, status, current_assigned_employee_id")
      .eq("id", assetId)
      .single();

    if (fetchErr || !asset) {
      throw new AppError("Asset not found or branch access denied", "NOT_FOUND", 404);
    }

    if (mode !== "restore" && (asset.status === "assigned" || asset.current_assigned_employee_id)) {
      throw new AppError("Return the active employee assignment before retiring or archiving", "ACTIVE_ASSIGNMENT", 400);
    }

    const patch =
      mode === "retire"
        ? { status: "retired", condition: "retired" }
        : mode === "archive"
          ? { is_archived: true, status: "retired" }
          : { is_archived: false, status: "available", condition: "good" };

    const { error } = await supabase.from("assets").update(patch).eq("id", assetId);
    if (error) throw new AppError(error.message, "UPDATE_FAILED", 400);

    await supabase.from("asset_activity_logs").insert({
      asset_id: assetId,
      branch_id: asset.branch_id,
      actor_id: actor.id,
      activity_type: mode,
      summary: `Asset ${mode} action executed`,
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: `asset_${mode}`,
      entityType: "asset",
      entityId: assetId,
    });

    revalidateAssetPaths(assetId);
    return { ok: true, data: { id: assetId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Upload a private image, invoice, or warranty document into `asset-documents` Storage. */
export async function uploadAssetDocumentAction(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "assets.register.create",
      "assets.register.edit",
      "assets.maintenance.manage",
      "inventory:create",
    ]);

    const parsed = assetDocMetaSchema.parse({
      assetId: String(formData.get("assetId") ?? ""),
      maintenanceId: formData.get("maintenanceId") ? String(formData.get("maintenanceId")) : null,
      docType: String(formData.get("docType") ?? "other"),
      title: String(formData.get("title") ?? ""),
    });

    const file = formData.get("file");
    if (!(file instanceof File) || file.size <= 0) {
      throw new AppError("Select a valid document or image file", "INVALID_FILE", 400);
    }
    if (file.size > MAX_ASSET_DOC_BYTES) {
      throw new AppError("File size must not exceed 10 MB", "FILE_TOO_LARGE", 400);
    }
    if (
      !ALLOWED_ASSET_DOC_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_ASSET_DOC_MIME_TYPES)[number]
      )
    ) {
      throw new AppError("Upload PDF, JPEG, PNG, or WEBP only", "UNSUPPORTED_MIME_TYPE", 400);
    }

    const supabase = await createClient();
    const { data: asset, error: aErr } = await supabase
      .from("assets")
      .select("id, branch_id")
      .eq("id", parsed.assetId)
      .single();

    if (aErr || !asset) {
      throw new AppError("Asset not found or branch access denied", "FORBIDDEN", 403);
    }

    const objectPath = `${parsed.assetId}/${crypto.randomUUID()}-${sanitizeAssetDocFilename(file.name)}`;
    const fileBytes = new Uint8Array(await file.arrayBuffer());

    const { error: uploadErr } = await supabase.storage
      .from(ASSET_DOCS_BUCKET)
      .upload(objectPath, fileBytes, { contentType: file.type, upsert: false });

    if (uploadErr) {
      throw new AppError(`Storage upload denied: ${uploadErr.message}`, "UPLOAD_FAILED", 403);
    }

    const { data: docRow, error: dbErr } = await supabase
      .from("asset_documents")
      .insert({
        asset_id: parsed.assetId,
        branch_id: asset.branch_id,
        maintenance_id: parsed.maintenanceId || null,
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
      await supabase.storage.from(ASSET_DOCS_BUCKET).remove([objectPath]);
      throw new AppError(dbErr?.message ?? "Failed to record asset document", "SAVE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "upload_asset_document",
      entityType: "asset_document",
      entityId: docRow.id,
      newData: { asset_id: parsed.assetId, doc_type: parsed.docType, title: parsed.title },
    });

    revalidateAssetPaths(parsed.assetId);
    return { ok: true, data: { id: docRow.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Delete an asset document from metadata and private Storage. */
export async function deleteAssetDocumentAction(input: {
  docId: string;
  assetId: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.register.edit", "assets.register.archive", "inventory:delete"]);
    const docId = uuidSchema.parse(input.docId);
    const assetId = uuidSchema.parse(input.assetId);
    const supabase = await createClient();

    const { data: doc, error: fetchErr } = await supabase
      .from("asset_documents")
      .select("id, title, storage_path")
      .eq("id", docId)
      .eq("asset_id", assetId)
      .single();

    if (fetchErr || !doc) throw new AppError("Document not found", "NOT_FOUND", 404);

    await supabase.storage.from(ASSET_DOCS_BUCKET).remove([doc.storage_path]);
    const { error } = await supabase.from("asset_documents").delete().eq("id", docId);
    if (error) throw new AppError(error.message, "DELETE_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "delete_asset_document",
      entityType: "asset_document",
      entityId: docId,
      oldData: { title: doc.title },
    });

    revalidateAssetPaths(assetId);
    return { ok: true, data: { id: docId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Assign an available asset to an employee via transactional SQL RPC. */
export async function assignAssetAction(
  input: z.input<typeof assetAssignSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.assignments.manage", "inventory:update"]);
    const parsed = assetAssignSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("assign_asset_tx", {
      p_asset_id: parsed.assetId,
      p_employee_id: parsed.employeeId,
      p_assigned_date: parsed.assignedDate,
      p_expected_return_date: parsed.expectedReturnDate || null,
      p_issued_condition: parsed.issuedCondition,
      p_accessories: parsed.accessoriesIssued || null,
      p_notes: parsed.notes || null,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to assign asset", "ASSIGN_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "assign_asset",
      entityType: "asset_assignment",
      entityId: data.id,
      newData: { asset_id: parsed.assetId, employee_id: parsed.employeeId },
    });

    revalidateAssetPaths(parsed.assetId);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Acknowledge receipt of an assigned asset by the holder or asset manager. */
export async function acknowledgeAssetAssignmentAction(
  assignmentId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAuth();
    const id = uuidSchema.parse(assignmentId);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("asset_assignments")
      .update({ employee_acknowledged: true, acknowledged_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "active")
      .select("id, asset_id, employee_id")
      .single();

    if (error || !data) {
      throw new AppError(error?.message ?? "Unable to acknowledge assignment", "ACK_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "acknowledge_asset_assignment",
      entityType: "asset_assignment",
      entityId: data.id,
    });

    revalidateAssetPaths(data.asset_id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Return an assigned asset via transactional SQL RPC. */
export async function returnAssetAction(
  input: z.input<typeof assetReturnSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.assignments.manage", "inventory:update"]);
    const parsed = assetReturnSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("return_asset_tx", {
      p_assignment_id: parsed.assignmentId,
      p_returned_date: parsed.returnedDate,
      p_returned_condition: parsed.returnedCondition,
      p_return_remarks: parsed.returnRemarks || null,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to return asset", "RETURN_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "return_asset",
      entityType: "asset_assignment",
      entityId: data.id,
      newData: { returned_condition: parsed.returnedCondition },
    });

    revalidateAssetPaths(data.asset_id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Request an employee, department, branch, or classroom/location transfer. */
export async function requestAssetTransferAction(
  input: z.input<typeof assetTransferRequestSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.transfers.manage", "inventory:update"]);
    const parsed = assetTransferRequestSchema.parse(input);
    const supabase = await createClient();

    const { data: asset, error: aErr } = await supabase
      .from("assets")
      .select("id, branch_id, department_id, location, current_assigned_employee_id, status, is_archived")
      .eq("id", parsed.assetId)
      .single();

    if (aErr || !asset) throw new AppError("Asset not found or branch access denied", "NOT_FOUND", 404);
    if (asset.is_archived || asset.status === "retired" || asset.status === "disposed") {
      throw new AppError("Retired assets cannot be transferred", "RETIRED_ASSET", 400);
    }

    const { data, error } = await supabase
      .from("asset_transfer_history")
      .insert({
        asset_id: asset.id,
        transfer_type: parsed.transferType,
        transfer_date: parsed.transferDate,
        from_branch_id: asset.branch_id,
        to_branch_id: parsed.toBranchId || asset.branch_id,
        from_department_id: asset.department_id,
        to_department_id: parsed.toDepartmentId || null,
        from_employee_id: asset.current_assigned_employee_id,
        to_employee_id: parsed.toEmployeeId || null,
        from_location: asset.location,
        to_location: parsed.toLocation || null,
        status: "pending",
        remarks: parsed.remarks || null,
        requested_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) throw new AppError(error?.message ?? "Failed to request transfer", "CREATE_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "request_asset_transfer",
      entityType: "asset_transfer",
      entityId: data.id,
      newData: { asset_id: asset.id, transfer_type: parsed.transferType },
    });

    revalidateAssetPaths(asset.id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Confirm a pending transfer atomically via SQL RPC. */
export async function confirmAssetTransferAction(
  transferId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.transfers.manage", "inventory:update"]);
    const id = uuidSchema.parse(transferId);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("confirm_asset_transfer_tx", { p_transfer_id: id });
    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to confirm transfer", "CONFIRM_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "confirm_asset_transfer",
      entityType: "asset_transfer",
      entityId: data.id,
    });

    revalidateAssetPaths(data.asset_id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Cancel a pending asset transfer request. */
export async function cancelAssetTransferAction(
  transferId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.transfers.manage", "inventory:update"]);
    const id = uuidSchema.parse(transferId);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("asset_transfer_history")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("status", "pending")
      .select("id, asset_id")
      .single();

    if (error || !data) throw new AppError(error?.message ?? "Transfer not pending", "CANCEL_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "cancel_asset_transfer",
      entityType: "asset_transfer",
      entityId: data.id,
    });

    revalidateAssetPaths(data.asset_id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Schedule asset maintenance and optionally place the asset under workshop maintenance immediately. */
export async function scheduleAssetMaintenanceAction(
  input: z.input<typeof assetMaintenanceScheduleSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.maintenance.manage", "inventory:update"]);
    const parsed = assetMaintenanceScheduleSchema.parse(input);
    const supabase = await createClient();

    const { data: asset, error: aErr } = await supabase
      .from("assets")
      .select("id, branch_id, status")
      .eq("id", parsed.assetId)
      .single();

    if (aErr || !asset) throw new AppError("Asset not found or branch access denied", "NOT_FOUND", 404);

    if (parsed.startImmediately && (asset.status === "assigned" || asset.status === "allocated")) {
      throw new AppError(
        "Return active employee assignment before moving asset immediately into maintenance",
        "ACTIVE_ASSIGNMENT",
        400
      );
    }

    const { data, error } = await supabase
      .from("asset_maintenance")
      .insert({
        asset_id: asset.id,
        branch_id: asset.branch_id,
        maintenance_category: parsed.maintenanceCategory,
        service_provider: parsed.serviceProvider,
        problem_description: parsed.problemDescription,
        scheduled_date: parsed.scheduledDate,
        repair_cost_inr: parsed.repairCostInr,
        status: "scheduled",
        finance_already_recorded: parsed.financeAlreadyRecorded,
        requested_by: actor.id,
      })
      .select("id")
      .single();

    if (error || !data) throw new AppError(error?.message ?? "Failed to create maintenance ticket", "CREATE_FAILED", 400);

    if (parsed.startImmediately) {
      const { error: startErr } = await supabase.rpc("manage_asset_maintenance_tx", {
        p_maintenance_id: data.id,
        p_next_status: "in_progress",
        p_service_date: parsed.scheduledDate,
      });
      if (startErr) throw new AppError(startErr.message, "TRANSITION_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: "schedule_asset_maintenance",
      entityType: "asset_maintenance",
      entityId: data.id,
      newData: { asset_id: asset.id, service_provider: parsed.serviceProvider },
    });

    revalidateAssetPaths(asset.id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Transition maintenance status (In Progress / Completed / Cancelled) and restore availability. */
export async function transitionAssetMaintenanceAction(
  input: z.input<typeof assetMaintenanceTransitionSchema>
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["assets.maintenance.manage", "inventory:update"]);
    const parsed = assetMaintenanceTransitionSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("manage_asset_maintenance_tx", {
      p_maintenance_id: parsed.maintenanceId,
      p_next_status: parsed.nextStatus,
      p_service_date: parsed.serviceDate || null,
      p_next_service_date: parsed.nextServiceDate || null,
      p_repair_cost_inr: parsed.repairCostInr ?? null,
      p_completion_notes: parsed.completionNotes || null,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to update maintenance status", "UPDATE_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "inventory",
      action: `maintenance_${parsed.nextStatus}`,
      entityType: "asset_maintenance",
      entityId: data.id,
      newData: { repair_cost_inr: data.repair_cost_inr },
    });

    revalidateAssetPaths(data.asset_id);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Optional Finance GL integration: post Asset Purchase (DR 1500) or Maintenance (DR 5610). */
export async function postAssetFinanceEntryAction(
  input: z.input<typeof postAssetFinanceSchema>
): Promise<ActionResult<{ journalEntryId: string; entryNumber: string }>> {
  try {
    const actor = await requireAnyPermission(["finance.journals.post", "finance.expenses.approve"]);
    if (!hasPermission(actor, "finance.journals.post") && !hasPermission(actor, "finance.expenses.approve")) {
      throw new AppError("Finance authorization required to post accounting entries", "FORBIDDEN", 403);
    }

    const parsed = postAssetFinanceSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("post_asset_finance_entry_tx", {
      p_kind: parsed.kind,
      p_record_id: parsed.recordId,
      p_bank_account_id: parsed.bankAccountId,
      p_posting_date: parsed.postingDate,
    });

    if (error || !data) {
      throw new AppError(error?.message ?? "Failed to post asset Finance journal entry", "FINANCE_POST_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "finance",
      action: `post_asset_${parsed.kind}_journal`,
      entityType: "journal_entry",
      entityId: data.id,
      newData: { entry_number: data.entry_number, record_id: parsed.recordId },
    });

    revalidateAssetPaths();
    return { ok: true, data: { journalEntryId: data.id, entryNumber: data.entry_number } };
  } catch (error) {
    return toActionError(error);
  }
}
