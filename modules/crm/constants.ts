export const LEAD_STAGES = [
  { key: "new_lead", label: "New Lead", color: "primary" },
  { key: "assigned", label: "Assigned", color: "info" },
  { key: "contacted", label: "Contacted", color: "info" },
  { key: "pitched", label: "Pitched", color: "info" },
  { key: "interested", label: "Interested", color: "warning" },
  { key: "follow_up", label: "Follow-up", color: "warning" },
  { key: "not_interested", label: "Not Interested", color: "default" },
  { key: "rnr", label: "RNR", color: "default" },
  { key: "enrolled", label: "Enrolled", color: "success" },
  { key: "lost", label: "Lost", color: "danger" },
] as const;

export type LeadStageKey = (typeof LEAD_STAGES)[number]["key"];

export const LEAD_STAGE_LABELS: Record<LeadStageKey, string> = Object.fromEntries(
  LEAD_STAGES.map((s) => [s.key, s.label])
) as Record<LeadStageKey, string>;

export const LEAD_PRIORITIES = ["low", "medium", "high"] as const;
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

export const LEAD_SOURCES = [
  { key: "meta_ads", label: "Meta Ads" },
  { key: "google_ads", label: "Google Ads" },
  { key: "website", label: "Website" },
  { key: "organic", label: "Organic" },
  { key: "manual", label: "Manual" },
  { key: "instagram", label: "Instagram" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "walk_in", label: "Walk-in" },
  { key: "referral", label: "Referral" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "phone", label: "Phone" },
  { key: "other", label: "Other" },
] as const;

export type LeadSourceKey = (typeof LEAD_SOURCES)[number]["key"];

export const FOLLOWUP_STATUSES = [
  "pending",
  "completed",
  "rescheduled",
  "cancelled",
] as const;

export type FollowUpStatus = (typeof FOLLOWUP_STATUSES)[number];

export const FOLLOWUP_CHANNELS = [
  "call",
  "whatsapp",
  "email",
  "in_person",
  "video",
] as const;

export type FollowUpChannel = (typeof FOLLOWUP_CHANNELS)[number];

export const CAMPAIGN_PLATFORMS = [
  { key: "meta_ads", label: "Meta Ads" },
  { key: "google_ads", label: "Google Ads" },
  { key: "website", label: "Website" },
  { key: "organic", label: "Organic" },
  { key: "manual", label: "Manual" },
] as const;

export type CampaignPlatform = (typeof CAMPAIGN_PLATFORMS)[number]["key"];
