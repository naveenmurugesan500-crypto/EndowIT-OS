-- Migration 0019 (Milestone 7): Marketing Automation Platform Schema, Integrations, Rules, WhatsApp & Permissions
-- Preserves existing CRM leads/campaigns/follow-ups as single master source of truth.

-- 1. Forward-Only Extensions to Existing CRM Campaigns & Leads
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS impressions BIGINT NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  ADD COLUMN IF NOT EXISTS reach BIGINT NOT NULL DEFAULT 0 CHECK (reach >= 0),
  ADD COLUMN IF NOT EXISTS clicks BIGINT NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  ADD COLUMN IF NOT EXISTS external_conversions BIGINT NOT NULL DEFAULT 0 CHECK (external_conversions >= 0),
  ADD COLUMN IF NOT EXISTS metric_source TEXT NOT NULL DEFAULT 'manual' CHECK (metric_source IN ('manual', 'meta_graph_api', 'google_ads_api'));

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS landing_page TEXT,
  ADD COLUMN IF NOT EXISTS referrer TEXT,
  ADD COLUMN IF NOT EXISTS utm_source TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS utm_content TEXT,
  ADD COLUMN IF NOT EXISTS utm_term TEXT,
  ADD COLUMN IF NOT EXISTS meta_form_id TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_in BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS whatsapp_opt_out_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_leads_branch_id ON public.leads(branch_id) WHERE branch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_leads_utm_campaign ON public.leads(utm_campaign) WHERE utm_campaign IS NOT NULL;

-- 2. Marketing Integrations Configuration (Server-Side Secrets Strictly Masked)
CREATE TABLE public.marketing_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL UNIQUE CHECK (provider IN ('meta', 'google_ads', 'website', 'n8n', 'whatsapp')),
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected', 'connected', 'error', 'token_expiring')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  secret_masked TEXT,
  secrets_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  token_expires_at TIMESTAMPTZ,
  last_sync_at TIMESTAMPTZ,
  last_sync_status TEXT,
  last_error TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_marketing_integrations_updated_at
  BEFORE UPDATE ON public.marketing_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.marketing_integrations (provider, display_name, status, config) VALUES
  ('meta', 'Meta Lead Ads (Graph API)', 'disconnected', '{"graph_api_version": "v21.0"}'::jsonb),
  ('google_ads', 'Google Ads API', 'disconnected', '{"api_version": "v18"}'::jsonb),
  ('website', 'EndowIT Website Lead Capture', 'connected', '{"rate_limit_per_min": 60, "require_api_key": false}'::jsonb),
  ('n8n', 'n8n Workflow Automation', 'disconnected', '{"timeout_ms": 8000}'::jsonb),
  ('whatsapp', 'WhatsApp Business Cloud API', 'disconnected', '{"graph_api_version": "v21.0"}'::jsonb)
ON CONFLICT (provider) DO NOTHING;

-- 3. Date-Wise Campaign Performance Metrics (Distinguishes API Sync vs Manual)
CREATE TABLE public.marketing_campaign_daily_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  metric_date DATE NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('meta_ads', 'google_ads', 'website', 'organic', 'manual')),
  metric_source TEXT NOT NULL DEFAULT 'manual' CHECK (metric_source IN ('manual', 'meta_graph_api', 'google_ads_api')),
  spend_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (spend_inr >= 0),
  impressions BIGINT NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  reach BIGINT NOT NULL DEFAULT 0 CHECK (reach >= 0),
  clicks BIGINT NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  platform_leads INTEGER NOT NULL DEFAULT 0 CHECK (platform_leads >= 0),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (campaign_id, metric_date, metric_source)
);

CREATE INDEX idx_mkt_daily_metrics_date ON public.marketing_campaign_daily_metrics(metric_date DESC, campaign_id);

-- 4. Idempotent Webhook & Ingestion Event Log
CREATE TABLE public.marketing_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('meta', 'google_ads', 'website', 'n8n', 'whatsapp')),
  event_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  external_event_id TEXT,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'duplicate', 'failed', 'retrying')),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts >= 1),
  next_retry_at TIMESTAMPTZ,
  error_message TEXT,
  sanitized_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  payload_hash TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  processed_at TIMESTAMPTZ
);

CREATE INDEX idx_mkt_webhook_events_status ON public.marketing_webhook_events(status, received_at DESC);
CREATE INDEX idx_mkt_webhook_events_provider ON public.marketing_webhook_events(provider, received_at DESC);

-- 5. Configurable Lead Assignment Rules
CREATE TABLE public.marketing_assignment_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  source_slug TEXT,
  strategy TEXT NOT NULL CHECK (strategy IN ('round_robin', 'course_based', 'branch_based', 'workload_based', 'manual')),
  target_user_ids UUID[] NOT NULL DEFAULT ARRAY[]::uuid[],
  fallback_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_assigned_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_marketing_assignment_rules_updated_at
  BEFORE UPDATE ON public.marketing_assignment_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Lead Nurturing & Automation Rule Engine
CREATE TABLE public.marketing_automation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  trigger_event TEXT NOT NULL CHECK (trigger_event IN ('lead.created', 'lead.assigned', 'lead.not_contacted', 'lead.stage_changed', 'lead.followup_due', 'lead.followup_overdue', 'student.converted')),
  conditions JSONB NOT NULL DEFAULT '{}'::jsonb,
  actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_marketing_automation_rules_updated_at
  BEFORE UPDATE ON public.marketing_automation_rules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.marketing_automation_rules (name, description, trigger_event, conditions, actions, is_active) VALUES
  ('New Lead Auto-Assign & Welcome', 'Automatically assigns a counsellor via active rule and dispatches approved welcome acknowledgement.', 'lead.created', '{}'::jsonb, '[{"type":"auto_assign"},{"type":"whatsapp_template","template":"welcome_enquiry"},{"type":"dispatch_n8n","event":"lead.created"}]'::jsonb, true),
  ('SLA Uncontacted Follow-up', 'Creates an urgent CRM callback follow-up if a new lead remains uncontacted beyond SLA.', 'lead.not_contacted', '{"sla_hours":2}'::jsonb, '[{"type":"create_followup","delay_hours":1,"notes":"Automated SLA callback reminder"},{"type":"dispatch_n8n","event":"lead.followup_due"}]'::jsonb, true),
  ('Interested Lead Course Brochure', 'Sends approved course brochure template when a lead moves to Interested.', 'lead.stage_changed', '{"stage":"interested"}'::jsonb, '[{"type":"whatsapp_template","template":"course_brochure"},{"type":"dispatch_n8n","event":"lead.stage_changed"}]'::jsonb, true),
  ('Overdue Follow-up Escalation', 'Dispatches counsellor notification workflow when a scheduled follow-up turns overdue.', 'lead.followup_overdue', '{}'::jsonb, '[{"type":"dispatch_n8n","event":"lead.followup_overdue"}]'::jsonb, true),
  ('Student Conversion Onboarding', 'Triggers Academics onboarding automation when a CRM lead enrolls as a student.', 'student.converted', '{}'::jsonb, '[{"type":"dispatch_n8n","event":"student.converted"}]'::jsonb, true)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE public.marketing_automation_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id UUID REFERENCES public.marketing_automation_rules(id) ON DELETE SET NULL,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  trigger_event TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'skipped', 'retrying')),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  action_summary TEXT,
  error_message TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  last_retried_at TIMESTAMPTZ
);

CREATE INDEX idx_mkt_auto_exec_status ON public.marketing_automation_executions(status, executed_at DESC);

-- 7. Official WhatsApp Business Cloud API Templates & Message History
CREATE TABLE public.whatsapp_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_name TEXT NOT NULL UNIQUE,
  language_code TEXT NOT NULL DEFAULT 'en',
  category TEXT NOT NULL CHECK (category IN ('utility', 'marketing', 'authentication')),
  body_preview TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'rejected', 'paused')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.whatsapp_templates (template_name, language_code, category, body_preview, status) VALUES
  ('welcome_enquiry', 'en', 'utility', 'Hello {{1}}, thank you for enquiring about {{2}} at EndowIT Academy. Our admissions counsellor will reach out shortly.', 'approved'),
  ('course_brochure', 'en', 'marketing', 'Hi {{1}}, here are the curriculum, batch timings, and placement highlights for {{2}} at EndowIT Academy.', 'approved'),
  ('followup_reminder', 'en', 'utility', 'Hi {{1}}, reminder for your scheduled counselling call with EndowIT Academy on {{2}}.', 'approved'),
  ('counsellor_alert', 'en', 'utility', 'New lead {{1}} ({{2}}) assigned to you for {{3}}. Please review in EndowIT OS CRM.', 'approved')
ON CONFLICT (template_name) DO NOTHING;

CREATE TABLE public.whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  recipient_phone_normalized TEXT NOT NULL,
  template_name TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'delivered', 'read', 'failed', 'skipped_opt_out')),
  error_message TEXT,
  sent_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_whatsapp_messages_lead ON public.whatsapp_messages(lead_id, created_at DESC);
CREATE TRIGGER trg_whatsapp_messages_updated_at BEFORE UPDATE ON public.whatsapp_messages FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Extend n8n Webhook Subscriptions & Automation Logs
ALTER TABLE public.webhook_subscriptions
  ADD COLUMN IF NOT EXISTS secret_masked TEXT,
  ADD COLUMN IF NOT EXISTS secret_hash TEXT,
  ADD COLUMN IF NOT EXISTS last_triggered_at TIMESTAMPTZ;

ALTER TABLE public.automation_logs
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS retryable BOOLEAN NOT NULL DEFAULT true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_automation_logs_idempotency
  ON public.automation_logs(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 9. Marketing Campaign Performance View (SECURITY INVOKER — Verified Revenue Only via Finance Invoices)
CREATE OR REPLACE VIEW public.marketing_campaign_performance_v
WITH (security_invoker = true) AS
SELECT
  c.id,
  c.name,
  c.platform,
  c.channel,
  c.external_campaign_id,
  c.adset_name,
  c.external_adset_id,
  c.ad_name,
  c.external_ad_id,
  c.course_id,
  c.branch_id,
  c.budget_inr,
  c.spend_inr,
  c.impressions,
  c.reach,
  c.clicks,
  c.start_date,
  c.end_date,
  c.status,
  c.sync_source,
  c.metric_source,
  c.last_synced_at,
  c.created_at,
  COUNT(l.id) FILTER (WHERE l.is_archived = false)::integer AS leads_generated,
  COUNT(l.id) FILTER (WHERE l.is_archived = false AND l.converted_student_id IS NOT NULL)::integer AS admissions_count,
  CASE
    WHEN COUNT(l.id) FILTER (WHERE l.is_archived = false) > 0
      THEN ROUND(c.spend_inr / COUNT(l.id) FILTER (WHERE l.is_archived = false), 2)
    ELSE 0::numeric(12, 2)
  END AS cost_per_lead_inr,
  CASE
    WHEN COUNT(l.id) FILTER (WHERE l.is_archived = false AND l.converted_student_id IS NOT NULL) > 0
      THEN ROUND(c.spend_inr / COUNT(l.id) FILTER (WHERE l.is_archived = false AND l.converted_student_id IS NOT NULL), 2)
    ELSE 0::numeric(12, 2)
  END AS cost_per_registration_inr,
  CASE
    WHEN COUNT(l.id) FILTER (WHERE l.is_archived = false) > 0
      THEN ROUND((COUNT(l.id) FILTER (WHERE l.is_archived = false AND l.converted_student_id IS NOT NULL)::numeric * 100.0) / COUNT(l.id) FILTER (WHERE l.is_archived = false), 2)
    ELSE 0::numeric(5, 2)
  END AS conversion_rate_pct,
  COALESCE((
    SELECT SUM(i.paid_inr)
    FROM public.leads cl
    JOIN public.invoices i ON i.student_id = cl.converted_student_id AND i.status <> 'void'
    WHERE COALESCE(cl.initial_campaign_id, cl.campaign_id) = c.id
      AND cl.is_archived = false
      AND cl.converted_student_id IS NOT NULL
  ), 0)::numeric(14, 2) AS verified_revenue_inr
FROM public.campaigns c
LEFT JOIN public.leads l ON COALESCE(l.initial_campaign_id, l.campaign_id) = c.id
GROUP BY c.id;

-- 10. 13 Granular Marketing Automation RBAC Permissions
INSERT INTO public.permissions (module, action, code, description) VALUES
  ('marketing', 'dashboard.view', 'marketing.dashboard.view', 'View marketing automation dashboard'),
  ('marketing', 'integrations.view', 'marketing.integrations.view', 'View integration status and masked settings'),
  ('marketing', 'integrations.manage', 'marketing.integrations.manage', 'Configure Meta, Google, Website, n8n & WhatsApp credentials'),
  ('marketing', 'campaigns.view', 'marketing.campaigns.view', 'View marketing campaigns and daily metrics'),
  ('marketing', 'campaigns.manage', 'marketing.campaigns.manage', 'Create, update, and sync marketing campaigns'),
  ('marketing', 'analytics.view', 'marketing.analytics.view', 'View campaign performance, CPL, and conversion analytics'),
  ('marketing', 'automation.view', 'marketing.automation.view', 'View automation rules and execution logs'),
  ('marketing', 'automation.manage', 'marketing.automation.manage', 'Create and edit assignment and nurturing automation rules'),
  ('marketing', 'automation.execute', 'marketing.automation.execute', 'Execute, replay, and retry automation rules'),
  ('marketing', 'webhooks.view', 'marketing.webhooks.view', 'View webhook subscriptions and event delivery logs'),
  ('marketing', 'webhooks.manage', 'marketing.webhooks.manage', 'Manage webhook subscriptions and replay failed events'),
  ('marketing', 'reports.export', 'marketing.reports.export', 'Export marketing campaign and lead attribution reports'),
  ('marketing', 'settings.manage', 'marketing.settings.manage', 'Manage marketing automation platform settings and templates')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code LIKE 'marketing.%'
WHERE r.slug IN ('super_admin', 'admin') ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'marketing.dashboard.view', 'marketing.integrations.view',
  'marketing.campaigns.view', 'marketing.campaigns.manage',
  'marketing.analytics.view',
  'marketing.automation.view', 'marketing.automation.manage', 'marketing.automation.execute',
  'marketing.webhooks.view', 'marketing.reports.export'
) WHERE r.slug = 'team_manager' ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'marketing.dashboard.view', 'marketing.campaigns.view', 'marketing.analytics.view'
) WHERE r.slug IN ('counselor', 'accountant') ON CONFLICT DO NOTHING;
