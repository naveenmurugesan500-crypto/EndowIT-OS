import { revalidatePath } from "next/cache";

export function revalidateMarketingPaths() {
  revalidatePath("/marketing");
  revalidatePath("/marketing/integrations");
  revalidatePath("/marketing/integrations/meta");
  revalidatePath("/marketing/integrations/google");
  revalidatePath("/marketing/integrations/website");
  revalidatePath("/marketing/integrations/n8n");
  revalidatePath("/marketing/integrations/whatsapp");
  revalidatePath("/marketing/campaigns");
  revalidatePath("/marketing/analytics");
  revalidatePath("/marketing/automation");
  revalidatePath("/marketing/automation/rules");
  revalidatePath("/marketing/automation/logs");
  revalidatePath("/marketing/webhooks");
  revalidatePath("/marketing/settings");
  revalidatePath("/crm");
  revalidatePath("/crm/campaigns");
  revalidatePath("/crm/dashboard");
  revalidatePath("/dashboard");
}

export const N8N_EVENT_CATALOG = [
  "lead.created",
  "lead.assigned",
  "lead.stage_changed",
  "lead.followup_due",
  "lead.followup_overdue",
  "campaign.created",
  "campaign.performance_updated",
  "student.converted",
] as const;

export const N8N_EXAMPLE_WORKFLOWS = [
  {
    id: "meta-to-crm",
    title: "1. Meta Lead Ads → EndowIT CRM",
    trigger: "Meta Leadgen Webhook → Graph API Lead Details → Unified Capture",
    description:
      "Receives Meta leadgen webhook, retrieves form fields via Graph API, normalizes +91 phone, preserves original campaign/adset/ad, and runs auto-assignment.",
    sampleJson: `{
  "name": "Meta Lead to EndowIT CRM",
  "nodes": [
    { "name": "Meta Leadgen Webhook", "type": "n8n-nodes-base.webhook", "path": "meta-lead-in" },
    { "name": "Fetch Graph API Lead", "type": "n8n-nodes-base.httpRequest", "url": "https://graph.facebook.com/v21.0/{{$json.leadgen_id}}" },
    { "name": "Push to EndowIT OS", "type": "n8n-nodes-base.httpRequest", "method": "POST", "url": "{{$env.ENDOWIT_BASE_URL}}/api/marketing/webhooks/n8n" }
  ]
}`,
  },
  {
    id: "website-to-crm",
    title: "2. Website Form → EndowIT CRM",
    trigger: "Landing Page Form Submit → POST /api/marketing/capture",
    description:
      "Captures course enquiries with full UTM parameters, landing page, referrer, honeypot validation, and rate limiting.",
    sampleJson: `{
  "name": "Website Enquiry to CRM",
  "endpoint": "/api/marketing/capture",
  "headers": { "Content-Type": "application/json", "X-EndowIT-Api-Key": "<OPTIONAL_KEY>" },
  "body": { "fullName": "Aarav Patel", "phone": "9876543210", "interestedCourse": "Full Stack Dev", "utmSource": "google", "utmCampaign": "dec-batch" }
}`,
  },
  {
    id: "new-lead-counsellor",
    title: "3. New Lead → Counsellor Notification",
    trigger: "lead.created / lead.assigned (Outbound HMAC Webhook)",
    description:
      "Sends Slack/Email/Teams alert to the auto-assigned counsellor immediately when a new marketing lead enters CRM.",
    sampleJson: `{
  "event": "lead.assigned",
  "headers": { "X-EndowIT-Signature": "sha256=<HMAC>", "X-EndowIT-Idempotency-Key": "<UUID>" },
  "payload": { "lead_code": "LD-2026-0042", "full_name": "Priya Verma", "assigned_to_email": "counsellor@endowit.in", "course": "Digital Marketing" }
}`,
  },
  {
    id: "assigned-whatsapp",
    title: "4. Lead Assigned → Official WhatsApp Welcome",
    trigger: "lead.assigned → WhatsApp Cloud API Template",
    description:
      "Dispatches approved Meta WhatsApp welcome_enquiry template respecting opt-in consent and idempotency lock.",
    sampleJson: `{
  "messaging_product": "whatsapp",
  "to": "919876543210",
  "type": "template",
  "template": { "name": "welcome_enquiry", "language": { "code": "en" } }
}`,
  },
  {
    id: "followup-due-reminder",
    title: "5. Follow-up Due → Reminder Workflow",
    trigger: "lead.followup_due / lead.followup_overdue",
    description:
      "Triggers counsellor SLA reminder and optional student appointment confirmation via WhatsApp followup_reminder template.",
    sampleJson: `{
  "event": "lead.followup_due",
  "payload": { "followup_id": "<UUID>", "lead_code": "LD-2026-0042", "scheduled_at_ist": "2026-12-16 15:00 IST", "counsellor_name": "Karthik" }
}`,
  },
  {
    id: "converted-onboarding",
    title: "6. Student Converted → Academics Onboarding Trigger",
    trigger: "student.converted",
    description:
      "Notifies Academics coordinator and student onboarding welcome flow once a CRM lead enrolls into an academy batch.",
    sampleJson: `{
  "event": "student.converted",
  "payload": { "lead_id": "<UUID>", "student_id": "<UUID>", "course_title": "Data Analytics Bootcamp", "initial_campaign_id": "<UUID>" }
}`,
  },
] as const;
