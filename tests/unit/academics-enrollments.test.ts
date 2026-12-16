import { describe, expect, it } from "vitest";
import {
  createEnrollmentSchema,
  updateEnrollmentStatusSchema,
} from "@/modules/academics/enrollments/schemas";

describe("Enrollment Management schemas & Finance snapshot validation", () => {
  it("validates enrollment creation with course fee snapshot, discount reason, and invoice ref", () => {
    const parsed = createEnrollmentSchema.parse({
      studentId: "11111111-1111-4111-8111-111111111111",
      batchId: "22222222-2222-4222-8222-222222222222",
      totalFeeInr: 45000,
      discountInr: 5000,
      discountReason: "Merit scholarship",
      invoiceReference: "INV-2026-0042",
      paymentStatus: "invoiced",
    });

    expect(parsed.totalFeeInr).toBe(45000);
    expect(parsed.discountInr).toBe(5000);
    expect(parsed.paymentStatus).toBe("invoiced");
  });

  it("rejects discounts exceeding course fee snapshot or missing discount reason", () => {
    const tooHigh = createEnrollmentSchema.safeParse({
      studentId: "11111111-1111-4111-8111-111111111111",
      batchId: "22222222-2222-4222-8222-222222222222",
      totalFeeInr: 20000,
      discountInr: 25000,
      discountReason: "Over-discounted",
    });
    expect(tooHigh.success).toBe(false);

    const noReason = createEnrollmentSchema.safeParse({
      studentId: "11111111-1111-4111-8111-111111111111",
      batchId: "22222222-2222-4222-8222-222222222222",
      totalFeeInr: 20000,
      discountInr: 2000,
    });
    expect(noReason.success).toBe(false);
  });

  it("requires cancellation reason when cancelling or dropping an enrollment", () => {
    const missingReason = updateEnrollmentStatusSchema.safeParse({
      enrollmentId: "11111111-1111-4111-8111-111111111111",
      status: "cancelled",
      reason: "",
    });
    expect(missingReason.success).toBe(false);

    const validCancel = updateEnrollmentStatusSchema.safeParse({
      enrollmentId: "11111111-1111-4111-8111-111111111111",
      status: "cancelled",
      paymentStatus: "refunded",
      reason: "Student relocated to another city",
    });
    expect(validCancel.success).toBe(true);
  });
});
