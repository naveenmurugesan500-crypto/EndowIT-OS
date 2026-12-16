import { z } from "zod";
import {
  indianPhoneSchema,
  inrAmountSchema,
  isoDateSchema,
  uuidSchema,
} from "@/lib/validations/common";

const reqStr = (label: string, min = 2, max = 140) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters`).max(max);

const optStr = (max = 300) => z.string().trim().max(max).optional().or(z.literal(""));

export const websiteCaptureSchema = z.object({
  fullName: reqStr("Full name", 2, 120),
  phone: indianPhoneSchema,
  email: z.string().trim().email("Valid email address required").optional().or(z.literal("")),
  city: optStr(80),
  interestedCourse: optStr(120),
  interestedCourseId: uuidSchema.optional().nullable(),
  branchId: uuidSchema.optional().nullable(),
  landingPage: optStr(300),
  referrer: optStr(300),
  utmSource: optStr(120),
  utmMedium: optStr(120),
  utmCampaign: optStr(120),
  utmContent: optStr(120),
  utmTerm: optStr(120),
  submissionTimestamp: optStr(60),
  whatsappOptIn: z.boolean().default(true),
  // Honeypot anti-spam field — bots fill this in
  website_hp: z.string().max(0, "Spam detected").optional().or(z.literal("")),
});

export const metaIntegrationConfigSchema = z.object({
  graphApiVersion: reqStr("Graph API version", 2, 20).default("v21.0"),
  pageId: optStr(80),
  pageName: optStr(120),
  adAccountId: optStr(80),
  accessToken: optStr(500),
  appSecret: optStr(200),
  verifyToken: optStr(120),
  tokenExpiresAt: optStr(40),
});

export const googleIntegrationConfigSchema = z.object({
  apiVersion: reqStr("API version", 2, 20).default("v18"),
  customerId: optStr(40),
  managerAccountId: optStr(40),
  developerToken: optStr(200),
  oauthClientId: optStr(200),
  oauthClientSecret: optStr(200),
  refreshToken: optStr(500),
});

export const n8nIntegrationConfigSchema = z.object({
  baseWebhookUrl: optStr(300),
  signingSecret: optStr(200),
  inboundApiKey: optStr(200),
  timeoutMs: z.coerce.number().int().min(1000).max(30000).default(8000),
});

export const whatsappIntegrationConfigSchema = z.object({
  graphApiVersion: reqStr("Graph API version", 2, 20).default("v21.0"),
  phoneNumberId: optStr(80),
  wabaId: optStr(80),
  verifyToken: optStr(120),
  accessToken: optStr(500),
});

export const websiteIntegrationConfigSchema = z.object({
  rateLimitPerMin: z.coerce.number().int().min(5).max(1000).default(60),
  requireApiKey: z.boolean().default(false),
  publicApiKey: optStr(200),
  defaultBranchId: uuidSchema.optional().nullable(),
});

export const marketingCampaignUpsertSchema = z.object({
  id: uuidSchema.optional(),
  name: reqStr("Campaign name", 2, 140),
  platform: z.enum(["meta_ads", "google_ads", "website", "organic", "manual"]),
  externalCampaignId: optStr(100),
  adsetName: optStr(120),
  adName: optStr(120),
  courseId: uuidSchema.optional().nullable(),
  branchId: uuidSchema.optional().nullable(),
  budgetInr: inrAmountSchema.default(0),
  spendInr: inrAmountSchema.default(0),
  impressions: z.coerce.number().int().min(0).default(0),
  clicks: z.coerce.number().int().min(0).default(0),
  startDate: isoDateSchema,
  endDate: isoDateSchema.optional().or(z.literal("")),
  status: z.enum(["planned", "active", "paused", "completed"]).default("active"),
  notes: optStr(400),
});

export const assignmentRuleSchema = z.object({
  id: uuidSchema.optional(),
  name: reqStr("Rule name", 2, 120),
  strategy: z.enum(["round_robin", "course_based", "branch_based", "workload_based", "manual"]),
  branchId: uuidSchema.optional().nullable(),
  courseId: uuidSchema.optional().nullable(),
  sourceSlug: optStr(40),
  targetUserIds: z.array(uuidSchema).default([]),
  fallbackUserId: uuidSchema.optional().nullable(),
  priority: z.coerce.number().int().min(1).max(1000).default(100),
  isActive: z.boolean().default(true),
});

export const automationRuleSchema = z.object({
  id: uuidSchema.optional(),
  name: reqStr("Rule name", 2, 120),
  description: optStr(300),
  triggerEvent: z.enum([
    "lead.created",
    "lead.assigned",
    "lead.not_contacted",
    "lead.stage_changed",
    "lead.followup_due",
    "lead.followup_overdue",
    "student.converted",
  ]),
  stageCondition: optStr(40),
  slaHours: z.coerce.number().int().min(0).max(168).default(0),
  actionAutoAssign: z.boolean().default(true),
  actionWhatsappTemplate: optStr(80),
  actionFollowupHours: z.coerce.number().int().min(0).max(168).default(0),
  actionDispatchN8n: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export const webhookSubscriptionSchema = z.object({
  name: reqStr("Subscription name", 2, 100),
  eventName: reqStr("Event name", 2, 80),
  targetUrl: z.string().trim().url("Valid HTTPS/HTTP webhook URL required"),
  signingSecret: optStr(200),
  isActive: z.boolean().default(true),
});

export const sendWhatsappTemplateSchema = z.object({
  leadId: uuidSchema,
  templateName: reqStr("Template name", 2, 80),
  idempotencyKey: optStr(120),
});
