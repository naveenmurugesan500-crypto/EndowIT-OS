import { z } from "zod";
import { inrAmountSchema, isoDateSchema, paginationSchema, uuidSchema } from "@/lib/validations/common";

const optionalText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null));

export const createCampaignSchema = z
  .object({
    name: z.string().trim().min(2, "Campaign name is required").max(150),
    platform: z.enum(["meta_ads", "google_ads", "website", "organic", "manual"]),
    externalCampaignId: optionalText(120),
    adsetName: optionalText(150),
    externalAdsetId: optionalText(120),
    adName: optionalText(150),
    externalAdId: optionalText(120),
    utmSource: optionalText(100),
    utmCampaign: optionalText(100),
    budgetInr: inrAmountSchema.default(0),
    spendInr: inrAmountSchema.default(0),
    startDate: isoDateSchema,
    endDate: isoDateSchema
      .nullable()
      .optional()
      .or(z.literal(""))
      .transform((val) => (val && val.length > 0 ? val : null)),
    status: z.enum(["planned", "active", "paused", "completed"]).default("active"),
    notes: optionalText(1500),
  })
  .refine((data) => !data.endDate || data.endDate >= data.startDate, {
    message: "End date must be on or after start date",
    path: ["endDate"],
  });

export const updateCampaignSchema = createCampaignSchema.safeExtend({
  campaignId: uuidSchema,
});

export const campaignFilterSchema = paginationSchema.extend({
  platform: z.string().optional().default("all"),
  status: z.string().optional().default("all"),
});

export type CreateCampaignInput = z.input<typeof createCampaignSchema>;
export type UpdateCampaignInput = z.input<typeof updateCampaignSchema>;
export type CampaignFilterInput = z.infer<typeof campaignFilterSchema>;
