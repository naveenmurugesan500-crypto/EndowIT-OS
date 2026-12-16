import { z } from "zod";
import {
  inrAmountSchema,
  isoDateSchema,
  uuidSchema,
} from "@/lib/validations/common";

const requiredStr = (label: string, min = 2, max = 120) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters`).max(max);

const optionalStr = (max = 300) => z.string().trim().max(max).optional().or(z.literal(""));

export const assetCategorySchema = z.object({
  id: uuidSchema.optional(),
  code: requiredStr("Category code", 2, 30).toLowerCase(),
  name: requiredStr("Category name", 2, 80),
  description: optionalStr(300),
  isIndividualTracked: z.boolean().default(true),
  defaultWarrantyMonths: z.coerce.number().int().min(0).max(120).default(12),
  isActive: z.boolean().default(true),
});

export const assetUpsertSchema = z
  .object({
    id: uuidSchema.optional(),
    assetName: requiredStr("Asset name", 2, 120),
    categoryId: uuidSchema,
    brand: optionalStr(80),
    model: optionalStr(80),
    serialNumber: optionalStr(100),
    purchaseDate: isoDateSchema.optional().or(z.literal("")),
    purchaseCostInr: inrAmountSchema.default(0),
    vendorId: uuidSchema.optional().nullable(),
    vendorName: optionalStr(120),
    warrantyStartDate: isoDateSchema.optional().or(z.literal("")),
    warrantyEndDate: isoDateSchema.optional().or(z.literal("")),
    warrantyProvider: optionalStr(120),
    warrantyReferenceNo: optionalStr(80),
    branchId: uuidSchema,
    departmentId: uuidSchema.optional().nullable(),
    location: optionalStr(120),
    condition: z.enum(["new", "good", "fair", "needs_repair", "retired"]).default("new"),
    status: z
      .enum(["available", "assigned", "maintenance", "retired", "disposed"])
      .default("available"),
    financeAlreadyRecorded: z.boolean().default(false),
    notes: optionalStr(500),
  })
  .refine(
    (v) =>
      !v.warrantyStartDate ||
      !v.warrantyEndDate ||
      v.warrantyEndDate >= v.warrantyStartDate,
    {
      message: "Warranty end date must be on or after start date",
      path: ["warrantyEndDate"],
    }
  );

export const assetAssignSchema = z
  .object({
    assetId: uuidSchema,
    employeeId: uuidSchema,
    assignedDate: isoDateSchema,
    expectedReturnDate: isoDateSchema.optional().or(z.literal("")),
    issuedCondition: z.enum(["new", "good", "fair", "needs_repair"]).default("good"),
    accessoriesIssued: optionalStr(200),
    notes: optionalStr(300),
  })
  .refine(
    (v) => !v.expectedReturnDate || v.expectedReturnDate >= v.assignedDate,
    {
      message: "Expected return date cannot precede assignment date",
      path: ["expectedReturnDate"],
    }
  );

export const assetReturnSchema = z.object({
  assignmentId: uuidSchema,
  returnedDate: isoDateSchema,
  returnedCondition: z.enum(["new", "good", "fair", "needs_repair", "retired"]).default("good"),
  returnRemarks: optionalStr(300),
});

export const assetTransferRequestSchema = z.object({
  assetId: uuidSchema,
  transferType: z.enum(["employee_to_employee", "department", "branch", "location"]),
  transferDate: isoDateSchema,
  toBranchId: uuidSchema.optional().nullable(),
  toDepartmentId: uuidSchema.optional().nullable(),
  toEmployeeId: uuidSchema.optional().nullable(),
  toLocation: optionalStr(120),
  remarks: optionalStr(300),
});

export const assetMaintenanceScheduleSchema = z.object({
  assetId: uuidSchema,
  maintenanceCategory: z.enum([
    "preventive",
    "repair",
    "hardware_upgrade",
    "warranty_claim",
    "calibration",
    "other",
  ]),
  serviceProvider: requiredStr("Service provider", 2, 120),
  problemDescription: requiredStr("Problem description", 3, 400),
  scheduledDate: isoDateSchema,
  repairCostInr: inrAmountSchema.default(0),
  startImmediately: z.boolean().default(true),
  financeAlreadyRecorded: z.boolean().default(false),
});

export const assetMaintenanceTransitionSchema = z.object({
  maintenanceId: uuidSchema,
  nextStatus: z.enum(["in_progress", "completed", "cancelled"]),
  serviceDate: isoDateSchema.optional().or(z.literal("")),
  nextServiceDate: isoDateSchema.optional().or(z.literal("")),
  repairCostInr: inrAmountSchema.optional(),
  completionNotes: optionalStr(400),
});

export const postAssetFinanceSchema = z.object({
  kind: z.enum(["purchase", "maintenance"]),
  recordId: uuidSchema,
  bankAccountId: uuidSchema,
  postingDate: isoDateSchema,
});
