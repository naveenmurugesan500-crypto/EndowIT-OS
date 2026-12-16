import { describe, expect, it } from "vitest";
import { normalizeIndianPhone } from "@/lib/utils/phone";
import {
  checkSlidingRateLimit,
  maskSecret,
  safeTokenEquals,
  sanitizeWebhookPayload,
  sha256Hex,
  signHmacSha256,
  verifyHmacSha256,
} from "@/modules/marketing/crypto";
import {
  parseMetaFieldData,
  parseMockedGoogleAdsSyncPayload,
} from "@/modules/marketing/parsers";
import {
  assignmentRuleSchema,
  automationRuleSchema,
  marketingCampaignUpsertSchema,
  sendWhatsappTemplateSchema,
  webhookSubscriptionSchema,
  websiteCaptureSchema,
} from "@/modules/marketing/validations";

describe("Marketing Security, Crypto & Privacy Utilities", () => {
  it("masks secrets without leaking full values", () => {
    expect(maskSecret(null)).toBeNull();
    expect(maskSecret("short")).toBe("••••••");
    expect(maskSecret("EAAGm0PX4ZCpsBA123456XYZ")).toBe("EAA••••••••6XYZ");
  });

  it("signs and verifies HMAC-SHA256 webhooks in constant time", () => {
    const raw = JSON.stringify({ event: "lead.created", lead_code: "LD-2026-0001" });
    const secret = "endowit_n8n_super_secret";
    const sig = signHmacSha256(raw, secret);

    expect(sig.startsWith("sha256=")).toBe(true);
    expect(verifyHmacSha256(raw, sig, secret)).toBe(true);
    expect(verifyHmacSha256(raw, sig, "wrong_secret")).toBe(false);
    expect(verifyHmacSha256(raw, "sha256=deadbeef", secret)).toBe(false);
    expect(safeTokenEquals("verify_abc123", "verify_abc123")).toBe(true);
    expect(safeTokenEquals("verify_abc123", "verify_xyz999")).toBe(false);
  });

  it("redacts tokens, emails, and phone numbers from logged webhook payloads", () => {
    const sanitized = sanitizeWebhookPayload({
      fullName: "Ananya Nair",
      phone: "+919876543210",
      email: "ananya.nair@example.com",
      access_token: "EAAG123SECRET",
      appSecret: "sec_12345",
      utm_campaign: "dec-meta-batch",
    });

    expect(sanitized.access_token).toBe("[REDACTED]");
    expect(sanitized.appSecret).toBe("[REDACTED]");
    expect(sanitized.phone).toBe("XXXXXXXXX3210");
    expect(sanitized.email).toBe("an***@example.com");
    expect(sanitized.utm_campaign).toBe("dec-meta-batch");
  });

  it("enforces sliding-window rate limits per client bucket", () => {
    const bucket = `test-ip-${Date.now()}`;
    expect(checkSlidingRateLimit(bucket, 2, 60_000).allowed).toBe(true);
    expect(checkSlidingRateLimit(bucket, 2, 60_000).allowed).toBe(true);
    expect(checkSlidingRateLimit(bucket, 2, 60_000)).toEqual({ allowed: false, remaining: 0 });
  });

  it("generates deterministic SHA-256 idempotency hashes", () => {
    expect(sha256Hex("meta:leadgen:123")).toBe(sha256Hex("meta:leadgen:123"));
    expect(sha256Hex("meta:leadgen:123")).not.toBe(sha256Hex("meta:leadgen:124"));
  });
});

describe("Marketing Unified Capture & Integration Schemas", () => {
  it("validates genuine website enquiries and rejects honeypot spam", () => {
    const valid = websiteCaptureSchema.safeParse({
      fullName: "Kiran Kumar",
      phone: "+91 98765 43210",
      email: "kiran@example.com",
      interestedCourse: "Digital Marketing",
      utmSource: "website",
      utmCampaign: "winter-dm",
      website_hp: "",
    });
    expect(valid.success).toBe(true);
    expect(normalizeIndianPhone("+91 98765 43210")).toBe("+919876543210");

    const spam = websiteCaptureSchema.safeParse({
      fullName: "Spam Bot",
      phone: "9876543210",
      website_hp: "http://spam-link.example",
    });
    expect(spam.success).toBe(false);
  });

  it("parses Meta Graph API leadgen field_data cleanly", () => {
    const parsed = parseMetaFieldData("lg_998877", {
      platform: "ig",
      campaign_id: "12020111",
      campaign_name: "Instagram Full Stack Dec",
      adset_name: "Chennai 21-30",
      ad_name: "Reel Testimonial #2",
      form_id: "form_555",
      field_data: [
        { name: "full_name", values: ["Divya Krishnan"] },
        { name: "phone_number", values: ["+919988776655"] },
        { name: "email", values: ["divya@example.com"] },
        { name: "course", values: ["Full Stack Web Development"] },
      ],
    });

    expect(parsed.fullName).toBe("Divya Krishnan");
    expect(parsed.phone).toBe("+919988776655");
    expect(parsed.utmSource).toBe("instagram");
    expect(parsed.campaignName).toBe("Instagram Full Stack Dec");
    expect(parsed.interestedCourse).toBe("Full Stack Web Development");
  });

  it("converts mocked Google Ads GAQL cost_micros accurately to INR", () => {
    const rows = parseMockedGoogleAdsSyncPayload([
      {
        campaignId: "gcamp_101",
        campaignName: "Google Search - Digital Marketing",
        date: "2026-12-16",
        costMicros: 1250_500_000,
        impressions: 4200,
        clicks: 215,
        conversions: 18,
      },
    ]);

    expect(rows[0]?.spendInr).toBe(1250.5);
    expect(rows[0]?.metricSource).toBe("google_ads_api");
    expect(rows[0]?.conversions).toBe(18);
  });

  it("validates campaign, assignment, automation, webhook, and WhatsApp schemas", () => {
    expect(
      marketingCampaignUpsertSchema.safeParse({
        name: "Meta Dec Batch",
        platform: "meta_ads",
        budgetInr: 25000,
        spendInr: 5000,
        startDate: "2026-12-16",
        status: "active",
      }).success
    ).toBe(true);

    expect(
      assignmentRuleSchema.safeParse({
        name: "Round Robin Counsellors",
        strategy: "round_robin",
        priority: 10,
      }).success
    ).toBe(true);

    expect(
      automationRuleSchema.safeParse({
        name: "Welcome Enquiry",
        triggerEvent: "lead.created",
        actionAutoAssign: true,
        actionWhatsappTemplate: "welcome_enquiry",
      }).success
    ).toBe(true);

    expect(
      webhookSubscriptionSchema.safeParse({
        name: "n8n Lead Hook",
        eventName: "lead.created",
        targetUrl: "https://n8n.endowit.in/webhook/leads",
      }).success
    ).toBe(true);

    expect(
      sendWhatsappTemplateSchema.safeParse({
        leadId: "00000000-0000-4000-8000-000000000001",
        templateName: "welcome_enquiry",
      }).success
    ).toBe(true);
  });
});
