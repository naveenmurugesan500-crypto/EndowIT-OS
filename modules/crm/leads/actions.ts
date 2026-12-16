"use server";

import { revalidatePath } from "next/cache";
import { requireAnyPermission, requirePermission } from "@/lib/auth/session";
import { writeAuditLog } from "@/lib/auth/audit";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { createClient } from "@/lib/supabase/server";
import { AppError, toActionError, type ActionResult } from "@/lib/utils/errors";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import {
  addLeadActivitySchema,
  assignLeadSchema,
  commitLeadImportSchema,
  createLeadSchema,
  previewLeadImportSchema,
  rawImportLeadRowSchema,
  updateLeadSchema,
  type AddLeadActivityInput,
  type AssignLeadInput,
  type CreateLeadInput,
  type RawImportLeadRow,
  type UpdateLeadInput,
} from "./schemas";

export interface DuplicatePhoneMatch {
  exists: boolean;
  leadId?: string;
  leadCode?: string;
  fullName?: string;
  normalizedPhone?: string;
}

export interface ImportPreviewRow {
  rowNumber: number;
  status: "valid" | "duplicate_db" | "duplicate_file" | "invalid";
  reason?: string;
  normalizedPhone: string | null;
  mapped: RawImportLeadRow | null;
  rawSummary: { fullName: string; phone: string; email: string; source: string };
}

/** Check whether an active lead already exists with the same normalized phone number. */
export async function checkDuplicatePhoneAction(
  phone: string,
  excludeLeadId?: string
): Promise<ActionResult<DuplicatePhoneMatch>> {
  try {
    await requireAnyPermission(["crm.leads.view", "crm.leads.create", "crm:read"]);
    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      return { ok: true, data: { exists: false } };
    }

    const supabase = await createClient();
    let query = supabase
      .from("leads")
      .select("id, lead_code, full_name, phone_normalized")
      .eq("phone_normalized", normalized)
      .eq("is_archived", false)
      .limit(1);

    if (excludeLeadId) {
      query = query.neq("id", excludeLeadId);
    }

    const { data, error } = await query;
    if (error) throw new AppError(error.message, "DUPLICATE_CHECK_FAILED", 400);

    const match = data?.[0];
    if (match) {
      return {
        ok: true,
        data: {
          exists: true,
          leadId: match.id,
          leadCode: match.lead_code,
          fullName: match.full_name,
          normalizedPhone: normalized,
        },
      };
    }

    return { ok: true, data: { exists: false, normalizedPhone: normalized } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Create a new lead with normalized phone duplicate protection and initial audit/activity logs. */
export async function createLeadAction(
  input: CreateLeadInput
): Promise<ActionResult<{ id: string; leadCode: string }>> {
  try {
    const actor = await requireAnyPermission(["crm.leads.create", "crm:create"]);
    const parsed = createLeadSchema.parse(input);
    const normalizedPhone = normalizeIndianPhone(parsed.phone);

    if (!normalizedPhone) {
      throw new AppError("Enter a valid phone number", "INVALID_PHONE", 400);
    }

    const canAssign = hasAnyPermission(actor, ["crm.leads.assign", "crm:update_all"]);
    const effectiveAssignedTo =
      parsed.assignedTo && !canAssign && parsed.assignedTo !== actor.id
        ? actor.id
        : parsed.assignedTo;

    const supabase = await createClient();

    // Pre-insert duplicate check (DB unique index uq_leads_phone_normalized_active also enforces this)
    const { data: existingDup } = await supabase
      .from("leads")
      .select("id, lead_code, full_name")
      .eq("phone_normalized", normalizedPhone)
      .eq("is_archived", false)
      .limit(1);

    if (existingDup && existingDup.length > 0) {
      throw new AppError(
        `Duplicate phone detected: ${existingDup[0].full_name} (${existingDup[0].lead_code}) already uses ${normalizedPhone}.`,
        "DUPLICATE_PHONE",
        409
      );
    }

    // Resolve source_id if omitted but source slug matches lead_sources
    let sourceId = parsed.sourceId;
    if (!sourceId) {
      const { data: srcRow } = await supabase
        .from("lead_sources")
        .select("id")
        .eq("slug", parsed.source)
        .maybeSingle();
      sourceId = srcRow?.id ?? null;
    }

    const initialStage = effectiveAssignedTo ? "assigned" : "new_lead";

    const { data: created, error } = await supabase
      .from("leads")
      .insert({
        full_name: parsed.fullName,
        phone: parsed.phone,
        email: parsed.email,
        city: parsed.city,
        interested_course_id: parsed.interestedCourseId,
        source_id: sourceId,
        initial_source_id: sourceId,
        source: parsed.source,
        campaign_id: parsed.campaignId,
        initial_campaign_id: parsed.campaignId,
        adset_name: parsed.adsetName,
        ad_name: parsed.adName,
        assigned_to: effectiveAssignedTo,
        stage: initialStage,
        priority: parsed.priority,
        expected_value_inr: parsed.expectedValueInr,
        notes: parsed.notes,
        created_by: actor.id,
      })
      .select("id, lead_code")
      .single();

    if (error || !created) {
      if (error?.code === "23505") {
        throw new AppError(
          `An active lead with mobile number ${normalizedPhone} already exists.`,
          "DUPLICATE_PHONE",
          409
        );
      }
      throw new AppError(error?.message ?? "Failed to create lead", "CREATE_FAILED", 400);
    }

    await Promise.all([
      supabase.from("lead_stage_history").insert({
        lead_id: created.id,
        from_stage: null,
        to_stage: initialStage,
        changed_by: actor.id,
        reason: "Lead created",
      }),
      supabase.from("lead_activities").insert({
        lead_id: created.id,
        actor_id: actor.id,
        activity_type: "created",
        summary: `Lead ${created.lead_code} created (${parsed.source})`,
        metadata: { stage: initialStage, source: parsed.source },
      }),
      effectiveAssignedTo
        ? supabase.from("lead_assignment_history").insert({
            lead_id: created.id,
            from_assigned_to: null,
            to_assigned_to: effectiveAssignedTo,
            assigned_by: actor.id,
            reason: "Initial assignment on creation",
          })
        : Promise.resolve({ error: null }),
    ]);

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "create",
      entityType: "lead",
      entityId: created.id,
      newData: {
        lead_code: created.lead_code,
        full_name: parsed.fullName,
        phone_normalized: normalizedPhone,
        stage: initialStage,
        source: parsed.source,
      },
    });

    revalidatePath("/crm");
    revalidatePath("/crm/pipeline");
    revalidatePath("/crm/dashboard");
    return { ok: true, data: { id: created.id, leadCode: created.lead_code } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Update lead fields while preserving original campaign/source attribution and auditing changes. */
export async function updateLeadAction(
  input: UpdateLeadInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission([
      "crm.leads.edit_all",
      "crm.leads.edit",
      "crm:update_all",
      "crm:update",
    ]);
    const parsed = updateLeadSchema.parse(input);
    const normalizedPhone = normalizeIndianPhone(parsed.phone);
    if (!normalizedPhone) {
      throw new AppError("Enter a valid phone number", "INVALID_PHONE", 400);
    }

    const supabase = await createClient();
    const { data: existing, error: fetchError } = await supabase
      .from("leads")
      .select("*")
      .eq("id", parsed.leadId)
      .single();

    if (fetchError || !existing) {
      throw new AppError("Lead not found or access denied", "NOT_FOUND", 404);
    }

    const canEditAll = hasAnyPermission(actor, ["crm.leads.edit_all", "crm:update_all"]);
    const isOwner =
      existing.assigned_to === actor.id ||
      (existing.assigned_to === null && existing.created_by === actor.id);

    if (!canEditAll && !isOwner) {
      throw new AppError("You can only edit leads assigned to you", "FORBIDDEN", 403);
    }

    const { data: dupCheck } = await supabase
      .from("leads")
      .select("id, lead_code, full_name")
      .eq("phone_normalized", normalizedPhone)
      .eq("is_archived", false)
      .neq("id", parsed.leadId)
      .limit(1);

    if (dupCheck && dupCheck.length > 0) {
      throw new AppError(
        `Duplicate phone detected: ${dupCheck[0].full_name} (${dupCheck[0].lead_code}) already uses ${normalizedPhone}.`,
        "DUPLICATE_PHONE",
        409
      );
    }

    const stageChanged = existing.stage !== parsed.stage;

    const { error: updateError } = await supabase
      .from("leads")
      .update({
        full_name: parsed.fullName,
        phone: parsed.phone,
        email: parsed.email,
        city: parsed.city,
        interested_course_id: parsed.interestedCourseId,
        source_id: parsed.sourceId,
        source: parsed.source,
        campaign_id: parsed.campaignId,
        adset_name: parsed.adsetName,
        ad_name: parsed.adName,
        priority: parsed.priority,
        expected_value_inr: parsed.expectedValueInr,
        notes: parsed.notes,
        stage: parsed.stage,
      })
      .eq("id", parsed.leadId);

    if (updateError) {
      throw new AppError(updateError.message, "UPDATE_FAILED", 400);
    }

    if (stageChanged) {
      await supabase.from("lead_stage_history").insert({
        lead_id: parsed.leadId,
        from_stage: existing.stage,
        to_stage: parsed.stage,
        changed_by: actor.id,
        reason: "Updated from lead edit form",
      });
    }

    await supabase.from("lead_activities").insert({
      lead_id: parsed.leadId,
      actor_id: actor.id,
      activity_type: stageChanged ? "stage_change" : "updated",
      summary: stageChanged
        ? `Updated lead and moved stage from ${existing.stage} to ${parsed.stage}`
        : "Updated lead profile details",
      metadata: { stage_changed: stageChanged },
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "update",
      entityType: "lead",
      entityId: parsed.leadId,
      oldData: {
        full_name: existing.full_name,
        phone: existing.phone,
        stage: existing.stage,
        priority: existing.priority,
      },
      newData: {
        full_name: parsed.fullName,
        phone_normalized: normalizedPhone,
        stage: parsed.stage,
        priority: parsed.priority,
      },
    });

    revalidatePath("/crm");
    revalidatePath(`/crm/leads/${parsed.leadId}`);
    revalidatePath("/crm/pipeline");
    return { ok: true, data: { id: parsed.leadId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Assign or reassign a lead to a counsellor inside an atomic DB transaction. */
export async function assignLeadAction(
  input: AssignLeadInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requireAnyPermission(["crm.leads.assign", "crm:update_all"]);
    const parsed = assignLeadSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("assign_lead_tx", {
      p_lead_id: parsed.leadId,
      p_to_assigned_to: parsed.assignedTo,
      p_reason: parsed.reason,
    });

    if (error) {
      throw new AppError(error.message, "ASSIGN_FAILED", 400);
    }

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "assign",
      entityType: "lead",
      entityId: parsed.leadId,
      newData: { assigned_to: parsed.assignedTo, reason: parsed.reason },
    });

    revalidatePath("/crm");
    revalidatePath(`/crm/leads/${parsed.leadId}`);
    revalidatePath("/crm/pipeline");
    return { ok: true, data: { id: data?.id ?? parsed.leadId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Log a call summary or internal counsellor note on a lead. */
export async function addLeadActivityAction(
  input: AddLeadActivityInput
): Promise<ActionResult<{ logged: boolean }>> {
  try {
    const actor = await requireAnyPermission([
      "crm.leads.edit_all",
      "crm.leads.edit",
      "crm:update",
    ]);
    const parsed = addLeadActivitySchema.parse(input);
    const supabase = await createClient();

    const { data: lead, error: leadErr } = await supabase
      .from("leads")
      .select("id")
      .eq("id", parsed.leadId)
      .single();

    if (leadErr || !lead) {
      throw new AppError("Lead not found or access denied", "NOT_FOUND", 404);
    }

    const { error } = await supabase.from("lead_activities").insert({
      lead_id: parsed.leadId,
      actor_id: actor.id,
      activity_type: parsed.activityType,
      summary: parsed.summary,
    });

    if (error) throw new AppError(error.message, "ACTIVITY_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: `log_${parsed.activityType}`,
      entityType: "lead",
      entityId: parsed.leadId,
      newData: { summary: parsed.summary },
    });

    revalidatePath(`/crm/leads/${parsed.leadId}`);
    return { ok: true, data: { logged: true } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Archive or restore a lead (requires crm.leads.delete). */
export async function archiveLeadAction(input: {
  leadId: string;
  archive: boolean;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("crm.leads.delete");
    const supabase = await createClient();

    const { error } = await supabase
      .from("leads")
      .update({
        is_archived: input.archive,
        archived_at: input.archive ? new Date().toISOString() : null,
      })
      .eq("id", input.leadId);

    if (error) throw new AppError(error.message, "ARCHIVE_FAILED", 400);

    await supabase.from("lead_activities").insert({
      lead_id: input.leadId,
      actor_id: actor.id,
      activity_type: "archived",
      summary: input.archive ? "Lead archived" : "Lead restored from archive",
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: input.archive ? "archive" : "restore",
      entityType: "lead",
      entityId: input.leadId,
    });

    revalidatePath("/crm");
    revalidatePath(`/crm/leads/${input.leadId}`);
    revalidatePath("/crm/pipeline");
    return { ok: true, data: { id: input.leadId } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Permanently delete an unconverted lead (requires crm.leads.delete). */
export async function deleteLeadAction(input: {
  leadId: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("crm.leads.delete");
    const supabase = await createClient();

    const { data: lead, error: fetchErr } = await supabase
      .from("leads")
      .select("id, lead_code, full_name, converted_student_id")
      .eq("id", input.leadId)
      .single();

    if (fetchErr || !lead) {
      throw new AppError("Lead not found or access denied", "NOT_FOUND", 404);
    }

    if (lead.converted_student_id) {
      throw new AppError(
        "Converted leads linked to student records cannot be permanently deleted; archive instead.",
        "CONFLICT",
        409
      );
    }

    const { error } = await supabase.from("leads").delete().eq("id", input.leadId);
    if (error) throw new AppError(error.message, "DELETE_FAILED", 400);

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "delete",
      entityType: "lead",
      entityId: input.leadId,
      oldData: { lead_code: lead.lead_code, full_name: lead.full_name },
    });

    revalidatePath("/crm");
    revalidatePath("/crm/pipeline");
    revalidatePath("/crm/dashboard");
    return { ok: true, data: { id: input.leadId } };
  } catch (error) {
    return toActionError(error);
  }
}

function normalizeImportRow(raw: Record<string, unknown>): Record<string, unknown> {
  const lowerMap: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    lowerMap[key.trim().toLowerCase().replace(/[\s-]+/g, "_")] = value;
  }

  return {
    fullName: String(lowerMap.full_name ?? lowerMap.name ?? lowerMap.student_name ?? "").trim(),
    phone: String(lowerMap.phone ?? lowerMap.mobile ?? lowerMap.phone_number ?? "").trim(),
    email: String(lowerMap.email ?? "").trim(),
    city: String(lowerMap.city ?? lowerMap.location ?? "").trim(),
    source: String(lowerMap.source ?? "manual").trim().toLowerCase() || "manual",
    courseCodeOrTitle: String(lowerMap.course ?? lowerMap.interested_course ?? "").trim(),
    adsetName: String(lowerMap.adset_name ?? lowerMap.adset ?? "").trim(),
    adName: String(lowerMap.ad_name ?? lowerMap.ad ?? "").trim(),
    priority: String(lowerMap.priority ?? "medium").trim().toLowerCase() || "medium",
    externalLeadId: String(lowerMap.external_lead_id ?? lowerMap.lead_id ?? "").trim(),
    notes: String(lowerMap.notes ?? "").trim(),
  };
}

/** Preview CSV/Excel lead import rows with phone normalization & duplicate detection before insert. */
export async function previewLeadImportAction(input: {
  filename: string;
  rows: Array<Record<string, unknown>>;
}): Promise<
  ActionResult<{
    previewRows: ImportPreviewRow[];
    counts: { total: number; valid: number; duplicateDb: number; duplicateFile: number; invalid: number };
  }>
> {
  try {
    await requireAnyPermission(["crm.leads.create", "crm:create"]);
    const parsed = previewLeadImportSchema.parse(input);
    const supabase = await createClient();

    const normalizedCandidates: string[] = [];
    const mappedInterim = parsed.rows.map((raw, idx) => {
      const candidate = normalizeImportRow(raw);
      const rowValidation = rawImportLeadRowSchema.safeParse(candidate);
      const normPhone = normalizeIndianPhone(String(candidate.phone ?? ""));
      if (rowValidation.success && normPhone) {
        normalizedCandidates.push(normPhone);
      }
      return { idx, candidate, rowValidation, normPhone };
    });

    const existingPhones = new Set<string>();
    if (normalizedCandidates.length > 0) {
      const uniquePhones = Array.from(new Set(normalizedCandidates));
      const { data: existingRows, error } = await supabase
        .from("leads")
        .select("phone_normalized")
        .in("phone_normalized", uniquePhones)
        .eq("is_archived", false);
      if (error) throw new AppError(error.message, "PREVIEW_FAILED", 400);
      for (const r of existingRows ?? []) {
        if (r.phone_normalized) existingPhones.add(r.phone_normalized);
      }
    }

    const seenInFile = new Set<string>();
    const previewRows: ImportPreviewRow[] = [];
    const counts = { total: mappedInterim.length, valid: 0, duplicateDb: 0, duplicateFile: 0, invalid: 0 };

    for (const item of mappedInterim) {
      const rawSummary = {
        fullName: String(item.candidate.fullName ?? ""),
        phone: String(item.candidate.phone ?? ""),
        email: String(item.candidate.email ?? ""),
        source: String(item.candidate.source ?? "manual"),
      };

      if (!item.rowValidation.success || !item.normPhone) {
        counts.invalid++;
        previewRows.push({
          rowNumber: item.idx + 1,
          status: "invalid",
          reason: item.rowValidation.success
            ? "Invalid phone format"
            : item.rowValidation.error.issues[0]?.message ?? "Validation failed",
          normalizedPhone: item.normPhone,
          mapped: null,
          rawSummary,
        });
        continue;
      }

      if (existingPhones.has(item.normPhone)) {
        counts.duplicateDb++;
        previewRows.push({
          rowNumber: item.idx + 1,
          status: "duplicate_db",
          reason: `Active lead already exists with ${item.normPhone}`,
          normalizedPhone: item.normPhone,
          mapped: item.rowValidation.data,
          rawSummary,
        });
        continue;
      }

      if (seenInFile.has(item.normPhone)) {
        counts.duplicateFile++;
        previewRows.push({
          rowNumber: item.idx + 1,
          status: "duplicate_file",
          reason: `Duplicate mobile ${item.normPhone} inside import file`,
          normalizedPhone: item.normPhone,
          mapped: item.rowValidation.data,
          rawSummary,
        });
        continue;
      }

      seenInFile.add(item.normPhone);
      counts.valid++;
      previewRows.push({
        rowNumber: item.idx + 1,
        status: "valid",
        normalizedPhone: item.normPhone,
        mapped: item.rowValidation.data,
        rawSummary,
      });
    }

    return { ok: true, data: { previewRows, counts } };
  } catch (error) {
    return toActionError(error);
  }
}

/** Commit previewed valid leads atomically with idempotency key and import job audit log. */
export async function commitLeadImportAction(input: {
  filename: string;
  idempotencyKey: string;
  campaignId?: string | null;
  assignedTo?: string | null;
  rows: RawImportLeadRow[];
}): Promise<ActionResult<{ inserted: number; skippedDuplicates: number }>> {
  try {
    const actor = await requireAnyPermission(["crm.leads.create", "crm:create"]);
    const parsed = commitLeadImportSchema.parse(input);
    const supabase = await createClient();

    // Prevent duplicate import submission
    const { data: priorJob } = await supabase
      .from("crm_import_jobs")
      .select("id, inserted_rows, skipped_duplicates")
      .eq("idempotency_key", parsed.idempotencyKey)
      .maybeSingle();

    if (priorJob) {
      return {
        ok: true,
        data: {
          inserted: priorJob.inserted_rows,
          skippedDuplicates: priorJob.skipped_duplicates,
        },
      };
    }

    const canAssign = hasAnyPermission(actor, ["crm.leads.assign", "crm:update_all"]);
    const effectiveAssignedTo =
      parsed.assignedTo && !canAssign && parsed.assignedTo !== actor.id
        ? actor.id
        : parsed.assignedTo;

    // Fetch courses and sources for optional name/code matching
    const [coursesRes, sourcesRes] = await Promise.all([
      supabase.from("courses").select("id, code, title").eq("is_active", true),
      supabase.from("lead_sources").select("id, slug").eq("is_active", true),
    ]);

    const courseLookup = new Map<string, string>();
    for (const c of coursesRes.data ?? []) {
      courseLookup.set(c.code.toLowerCase(), c.id);
      courseLookup.set(c.title.toLowerCase(), c.id);
    }

    const sourceLookup = new Map<string, string>();
    for (const s of sourcesRes.data ?? []) {
      sourceLookup.set(s.slug.toLowerCase(), s.id);
    }

    const normalizedList = parsed.rows
      .map((r) => normalizeIndianPhone(r.phone))
      .filter((p): p is string => Boolean(p));

    const { data: existingRows } = await supabase
      .from("leads")
      .select("phone_normalized")
      .in("phone_normalized", Array.from(new Set(normalizedList)))
      .eq("is_archived", false);

    const existingSet = new Set(
      (existingRows ?? []).map((e) => e.phone_normalized).filter((p): p is string => Boolean(p))
    );

    const toInsert: Array<Record<string, unknown>> = [];
    const seen = new Set<string>();
    let skippedDuplicates = 0;

    for (const row of parsed.rows) {
      const norm = normalizeIndianPhone(row.phone);
      if (!norm || existingSet.has(norm) || seen.has(norm)) {
        skippedDuplicates++;
        continue;
      }
      seen.add(norm);
      const sourceId = sourceLookup.get(row.source) ?? null;
      const courseId = row.courseCodeOrTitle
        ? (courseLookup.get(row.courseCodeOrTitle.toLowerCase()) ?? null)
        : null;

      toInsert.push({
        full_name: row.fullName,
        phone: row.phone,
        email: row.email,
        city: row.city,
        source: row.source,
        source_id: sourceId,
        initial_source_id: sourceId,
        campaign_id: parsed.campaignId,
        initial_campaign_id: parsed.campaignId,
        adset_name: row.adsetName,
        ad_name: row.adName,
        interested_course_id: courseId,
        assigned_to: effectiveAssignedTo,
        stage: effectiveAssignedTo ? "assigned" : "new_lead",
        priority: row.priority,
        external_lead_id: row.externalLeadId,
        notes: row.notes,
        created_by: actor.id,
      });
    }

    let insertedIds: Array<{ id: string; lead_code: string }> = [];
    if (toInsert.length > 0) {
      const { data: inserted, error: insertError } = await supabase
        .from("leads")
        .insert(toInsert)
        .select("id, lead_code");

      if (insertError) {
        throw new AppError(`Import failed: ${insertError.message}`, "IMPORT_FAILED", 400);
      }
      insertedIds = inserted ?? [];
    }

    if (insertedIds.length > 0) {
      await supabase.from("lead_activities").insert(
        insertedIds.map((l) => ({
          lead_id: l.id,
          actor_id: actor.id,
          activity_type: "import",
          summary: `Imported from ${parsed.filename}`,
        }))
      );
    }

    await supabase.from("crm_import_jobs").insert({
      filename: parsed.filename,
      idempotency_key: parsed.idempotencyKey,
      total_rows: parsed.rows.length,
      inserted_rows: insertedIds.length,
      skipped_duplicates: skippedDuplicates,
      error_rows: 0,
      imported_by: actor.id,
    });

    await writeAuditLog({
      actorId: actor.id,
      module: "crm",
      action: "import",
      entityType: "lead",
      newData: {
        filename: parsed.filename,
        inserted: insertedIds.length,
        skipped_duplicates: skippedDuplicates,
      },
    });

    revalidatePath("/crm");
    revalidatePath("/crm/pipeline");
    revalidatePath("/crm/dashboard");
    return {
      ok: true,
      data: { inserted: insertedIds.length, skippedDuplicates },
    };
  } catch (error) {
    return toActionError(error);
  }
}
