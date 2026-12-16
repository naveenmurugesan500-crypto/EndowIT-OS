import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { getISTTodayUtcRange, parseISTDateTimeInputToUTC } from "@/lib/utils/date";
import { LEAD_STAGES } from "@/modules/crm/constants";
import { computeCampaignKpis } from "@/modules/crm/campaigns/kpis";
import { syncMetaCampaignInsights } from "@/modules/crm/campaigns/meta-adapter";
import { createCampaignSchema } from "@/modules/crm/campaigns/schemas";
import {
  createFollowUpSchema,
  rescheduleFollowUpSchema,
} from "@/modules/crm/followups/schemas";
import {
  convertLeadToStudentSchema,
  transitionStageSchema,
} from "@/modules/crm/pipeline/schemas";

const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("Pipeline stages & schemas", () => {
  it("defines all 10 required EndowIT sales pipeline stages", () => {
    const labels = LEAD_STAGES.map((s) => s.label);
    expect(labels).toEqual([
      "New Lead",
      "Assigned",
      "Contacted",
      "Pitched",
      "Interested",
      "Follow-up",
      "Not Interested",
      "RNR",
      "Enrolled",
      "Lost",
    ]);
  });

  it("validates stage transitions and student conversion payloads", () => {
    expect(
      transitionStageSchema.safeParse({
        leadId: VALID_UUID,
        toStage: "enrolled",
        reason: "Paid registration fee",
      }).success
    ).toBe(true);

    expect(
      transitionStageSchema.safeParse({
        leadId: VALID_UUID,
        toStage: "invalid_stage",
      }).success
    ).toBe(false);

    expect(
      convertLeadToStudentSchema.safeParse({
        leadId: VALID_UUID,
        notes: "Batch FSWD-01",
      }).success
    ).toBe(true);
  });
});

describe("Follow-up IST scheduling & idempotency", () => {
  it("converts IST datetime-local inputs (+05:30) to UTC accurately", () => {
    // 2026-12-15 14:30 IST === 2026-12-15T09:00:00.000Z
    expect(parseISTDateTimeInputToUTC("2026-12-15T14:30")).toBe("2026-12-15T09:00:00.000Z");

    const range = getISTTodayUtcRange(new Date("2026-12-15T12:00:00Z"));
    expect(range.startUtc).toBe("2026-12-14T18:30:00.000Z");
    expect(range.endUtc).toBe("2026-12-15T18:29:59.999Z");
  });

  it("requires idempotencyKey on create and reschedule schemas", () => {
    expect(
      createFollowUpSchema.safeParse({
        leadId: VALID_UUID,
        scheduledAtIst: "2026-12-16T11:00",
        channel: "call",
        idempotencyKey: "12345678-idem",
      }).success
    ).toBe(true);

    expect(
      createFollowUpSchema.safeParse({
        leadId: VALID_UUID,
        scheduledAtIst: "2026-12-16T11:00",
        channel: "call",
        idempotencyKey: "short",
      }).success
    ).toBe(false);

    expect(
      rescheduleFollowUpSchema.safeParse({
        followUpId: VALID_UUID,
        nextScheduledAtIst: "2026-12-17T15:00",
        idempotencyKey: "12345678-resched",
      }).success
    ).toBe(true);
  });
});

describe("Campaign KPIs, schemas & Meta adapter", () => {
  it("computes CPL, CPA, and conversion rate accurately", () => {
    expect(
      computeCampaignKpis({ spendInr: 25000, leadsGenerated: 50, admissionsCount: 5 })
    ).toEqual({
      costPerLeadInr: 500,
      costPerAdmissionInr: 5000,
      conversionRatePct: 10,
    });

    expect(
      computeCampaignKpis({ spendInr: 10000, leadsGenerated: 0, admissionsCount: 0 })
    ).toEqual({
      costPerLeadInr: 0,
      costPerAdmissionInr: 0,
      conversionRatePct: 0,
    });
  });

  it("validates campaign endDate >= startDate and Meta adapter safety", async () => {
    expect(
      createCampaignSchema.safeParse({
        name: "Meta Lead Ads Dec",
        platform: "meta_ads",
        budgetInr: 50000,
        spendInr: 12500,
        startDate: "2026-12-01",
        endDate: "2026-11-30",
      }).success
    ).toBe(false);

    const metaRes = await syncMetaCampaignInsights();
    expect(metaRes.configured).toBe(false);
    expect(metaRes.insights).toEqual([]);
  });
});
