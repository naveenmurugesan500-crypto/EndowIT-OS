import { describe, expect, it } from "vitest";
import { parseCsvRecords } from "@/lib/utils/import-parser";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import {
  assignLeadSchema,
  commitLeadImportSchema,
  createLeadSchema,
  leadFilterSchema,
  rawImportLeadRowSchema,
} from "@/modules/crm/leads/schemas";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("Phone normalization & duplicate canonicalization", () => {
  it("normalizes Indian mobile numbers with and without +91 identically", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("+91 98765-43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("919876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("09876543210")).toBe("+919876543210");
  });

  it("returns null for empty or invalid short strings", () => {
    expect(normalizeIndianPhone("")).toBeNull();
    expect(normalizeIndianPhone("123")).toBeNull();
  });
});

describe("Lead validation & CSV import parsing", () => {
  it("validates lead creation payloads and applies defaults", () => {
    const parsed = createLeadSchema.parse({
      fullName: "Karthik Nair",
      phone: "9876543210",
      email: "Karthik@Example.com",
      source: "meta_ads",
      priority: "high",
    });

    expect(parsed.email).toBe("karthik@example.com");
    expect(parsed.source).toBe("meta_ads");
    expect(parsed.expectedValueInr).toBe(0);
  });

  it("parses RFC-4180 CSV import rows and validates schema", () => {
    const csv =
      '\uFEFFfull_name,phone,email,city,source\n"Nair, Karthik",+91 98765 43210,karthik@example.com,Kochi,website\n';
    const rows = parseCsvRecords(csv);
    expect(rows).toHaveLength(1);

    const validRow = rawImportLeadRowSchema.safeParse({
      fullName: rows[0].full_name,
      phone: rows[0].phone,
      email: rows[0].email,
      city: rows[0].city,
      source: rows[0].source,
    });
    expect(validRow.success).toBe(true);
  });

  it("validates assignment, import commit idempotency, and filter defaults", () => {
    expect(
      assignLeadSchema.safeParse({
        leadId: VALID_UUID,
        assignedTo: VALID_UUID,
        reason: "Routing to counselor",
      }).success
    ).toBe(true);

    expect(
      commitLeadImportSchema.safeParse({
        filename: "leads.csv",
        idempotencyKey: "12345678-key",
        rows: [{ fullName: "Test Lead", phone: "9876543210" }],
      }).success
    ).toBe(true);

    expect(leadFilterSchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      search: "",
      stage: "all",
      priority: "all",
      source: "all",
      assignedTo: "all",
      courseId: "all",
      archived: "active",
    });
  });
});
