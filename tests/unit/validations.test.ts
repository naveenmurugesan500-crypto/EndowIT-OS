import { describe, expect, it } from "vitest";
import {
  indianPhoneSchema,
  inrAmountSchema,
  isoDateSchema,
  paginationSchema,
  positiveInrAmountSchema,
} from "@/lib/validations/common";

describe("Common Zod validations", () => {
  it("validates Indian mobile numbers", () => {
    expect(indianPhoneSchema.safeParse("9876543210").success).toBe(true);
    expect(indianPhoneSchema.safeParse("+91 9876543210").success).toBe(true);
    expect(indianPhoneSchema.safeParse("+91 98111 22334").success).toBe(true);
    expect(indianPhoneSchema.safeParse("09811122334").success).toBe(true);
    expect(indianPhoneSchema.safeParse("1234567890").success).toBe(false);
  });

  it("validates INR amounts and ISO dates", () => {
    expect(inrAmountSchema.safeParse("0").success).toBe(true);
    expect(positiveInrAmountSchema.safeParse(0).success).toBe(false);
    expect(positiveInrAmountSchema.safeParse(15000).success).toBe(true);
    expect(isoDateSchema.safeParse("2026-12-15").success).toBe(true);
    expect(isoDateSchema.safeParse("15-12-2026").success).toBe(false);
  });

  it("applies pagination defaults", () => {
    const parsed = paginationSchema.parse({});
    expect(parsed).toEqual({ page: 1, pageSize: 20, search: "" });
  });
});
