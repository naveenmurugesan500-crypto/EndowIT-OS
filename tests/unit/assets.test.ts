import { describe, expect, it } from "vitest";
import { canAssignAsset, evaluateWarrantyStatus } from "@/modules/assets/utils";
import {
  assetAssignSchema,
  assetMaintenanceScheduleSchema,
  assetUpsertSchema,
} from "@/modules/assets/validations";

describe("Asset & Equipment pure domain logic and validations", () => {
  it("evaluates warranty expiration windows accurately against IST dates", () => {
    expect(evaluateWarrantyStatus(null, "2026-12-16")).toEqual({
      status: "none",
      daysRemaining: null,
    });
    expect(evaluateWarrantyStatus("2026-12-10", "2026-12-16")).toEqual({
      status: "expired",
      daysRemaining: -6,
    });
    expect(evaluateWarrantyStatus("2026-12-31", "2026-12-16")).toEqual({
      status: "expiring_30",
      daysRemaining: 15,
    });
    expect(evaluateWarrantyStatus("2027-01-30", "2026-12-16")).toEqual({
      status: "expiring_60",
      daysRemaining: 45,
    });
    expect(evaluateWarrantyStatus("2027-06-01", "2026-12-16").status).toBe("active");
  });

  it("blocks assigning retired, archived, maintenance, or already-assigned assets", () => {
    expect(
      canAssignAsset({ status: "available", isArchived: false, hasActiveAssignment: false }).allowed
    ).toBe(true);
    expect(
      canAssignAsset({ status: "maintenance", isArchived: false, hasActiveAssignment: false }).allowed
    ).toBe(false);
    expect(
      canAssignAsset({ status: "retired", isArchived: false, hasActiveAssignment: false }).allowed
    ).toBe(false);
    expect(
      canAssignAsset({ status: "available", isArchived: true, hasActiveAssignment: false }).allowed
    ).toBe(false);
    expect(
      canAssignAsset({ status: "assigned", isArchived: false, hasActiveAssignment: true }).allowed
    ).toBe(false);
  });

  it("validates warranty ordering, assignment return dates, and maintenance costs", () => {
    const badWarranty = assetUpsertSchema.safeParse({
      assetName: "Dell Latitude 5440",
      categoryId: "11111111-1111-4111-8111-111111111111",
      branchId: "11111111-1111-4111-8111-111111111112",
      warrantyStartDate: "2026-12-16",
      warrantyEndDate: "2026-12-01",
    });
    expect(badWarranty.success).toBe(false);

    const badAssign = assetAssignSchema.safeParse({
      assetId: "11111111-1111-4111-8111-111111111111",
      employeeId: "11111111-1111-4111-8111-111111111112",
      assignedDate: "2026-12-16",
      expectedReturnDate: "2026-12-10",
    });
    expect(badAssign.success).toBe(false);

    const validMaint = assetMaintenanceScheduleSchema.safeParse({
      assetId: "11111111-1111-4111-8111-111111111111",
      maintenanceCategory: "repair",
      serviceProvider: "Dell Authorized Service",
      problemDescription: "Replace battery pack",
      scheduledDate: "2026-12-16",
      repairCostInr: 4500,
    });
    expect(validMaint.success).toBe(true);
  });
});
