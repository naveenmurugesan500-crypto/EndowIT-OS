import { describe, expect, it } from "vitest";
import {
  createBatchSchema,
  transferBatchSchema,
  updateBatchSchema,
} from "@/modules/academics/batches/schemas";

describe("Batch Management schemas", () => {
  it("validates batch creation and end date order", () => {
    const valid = createBatchSchema.parse({
      courseId: "11111111-1111-4111-8111-111111111111",
      name: "Morning Full Stack Jan",
      startDate: "2026-12-20",
      endDate: "2027-04-20",
      scheduleSummary: "Mon-Fri 10:00-12:00 IST",
      mode: "hybrid",
      capacity: 30,
      status: "upcoming",
    });

    expect(valid.capacity).toBe(30);
    expect(valid.mode).toBe("hybrid");
  });

  it("rejects end date earlier than start date and invalid capacities", () => {
    const invalidDates = createBatchSchema.safeParse({
      courseId: "11111111-1111-4111-8111-111111111111",
      name: "Bad Dates Batch",
      startDate: "2026-12-20",
      endDate: "2026-12-01",
      scheduleSummary: "Mon-Fri 10:00-12:00",
      capacity: 0,
    });
    expect(invalidDates.success).toBe(false);
  });

  it("validates batch update and transfer payloads", () => {
    const transfer = transferBatchSchema.parse({
      enrollmentId: "11111111-1111-4111-8111-111111111111",
      toBatchId: "22222222-2222-4222-8222-222222222222",
      reason: "Moved to weekend cohort",
    });
    expect(transfer.reason).toBe("Moved to weekend cohort");

    const upd = updateBatchSchema.safeParse({
      batchId: "33333333-3333-4333-8333-333333333333",
      courseId: "11111111-1111-4111-8111-111111111111",
      name: "Updated Cohort",
      startDate: "2026-12-20",
      scheduleSummary: "Sat-Sun 10:00-14:00",
      capacity: 25,
    });
    expect(upd.success).toBe(true);
  });
});
