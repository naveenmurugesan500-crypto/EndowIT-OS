export type WarrantyStatus = "expired" | "expiring_30" | "expiring_60" | "active" | "none";

/** Compute warranty health and days remaining relative to an IST YYYY-MM-DD reference date. */
export function evaluateWarrantyStatus(
  warrantyEndDate: string | null | undefined,
  referenceDateIso: string
): {
  status: WarrantyStatus;
  daysRemaining: number | null;
} {
  if (!warrantyEndDate) {
    return { status: "none", daysRemaining: null };
  }
  const endMs = Date.parse(`${warrantyEndDate}T00:00:00Z`);
  const refMs = Date.parse(`${referenceDateIso}T00:00:00Z`);
  if (Number.isNaN(endMs) || Number.isNaN(refMs)) {
    return { status: "none", daysRemaining: null };
  }

  const daysRemaining = Math.round((endMs - refMs) / 86_400_000);
  if (daysRemaining < 0) return { status: "expired", daysRemaining };
  if (daysRemaining <= 30) return { status: "expiring_30", daysRemaining };
  if (daysRemaining <= 60) return { status: "expiring_60", daysRemaining };
  return { status: "active", daysRemaining };
}

/** Determine whether an asset status permits issuing a new staff assignment. */
export function canAssignAsset(params: {
  status: string;
  isArchived: boolean;
  hasActiveAssignment: boolean;
}): { allowed: boolean; reason?: string } {
  if (params.isArchived || params.status === "retired" || params.status === "disposed") {
    return { allowed: false, reason: "Retired or archived assets cannot be assigned." };
  }
  if (params.status === "maintenance") {
    return { allowed: false, reason: "Assets under maintenance cannot be assigned." };
  }
  if (
    params.hasActiveAssignment ||
    params.status === "assigned" ||
    params.status === "allocated"
  ) {
    return { allowed: false, reason: "Asset already has an active assignment." };
  }
  return { allowed: true };
}
