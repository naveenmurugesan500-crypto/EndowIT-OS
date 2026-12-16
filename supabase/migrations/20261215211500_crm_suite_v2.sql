-- Migration 0007 (Milestone 2 Step 1): Complete CRM Suite Schema, Transactions & Granular RBAC
-- Non-destructive forward-only migration extending CRM tables, adding history/activity/import tables,
-- adding dot-delimited CRM permissions, team_manager role, and transactional SECURITY INVOKER RPCs.

-- 1. Phone normalization helper (immutable for generated/indexed usage)
CREATE OR REPLACE FUNCTION public.normalize_indian_phone(raw_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  digits TEXT;
BEGIN
  IF raw_phone IS NULL THEN
    RETURN NULL;
  END IF;

  digits := regexp_replace(raw_phone, '[^0-9]', '', 'g');

  IF length(digits) = 12 AND left(digits, 2) = '91' AND substr(digits, 3, 1) IN ('6', '7', '8', '9') THEN
    RETURN '+91' || substr(digits, 3, 10);
  ELSIF length(digits) = 11 AND left(digits, 1) = '0' AND substr(digits, 2, 1) IN ('6', '7', '8', '9') THEN
    RETURN '+91' || substr(digits, 2, 10);
  ELSIF length(digits) = 10 AND left(digits, 1) IN ('6', '7', '8', '9') THEN
    RETURN '+91' || digits;
  ELSIF length(digits) > 0 THEN
    RETURN '+' || digits;
  END IF;

  RETURN NULL;
END;
$$;

-- 2. Lead Sources reference table
CREATE TABLE public.lead_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL CHECK (platform IN ('meta_ads', 'google_ads', 'website', 'organic', 'manual', 'other')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_lead_sources_updated_at
  BEFORE UPDATE ON public.lead_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.lead_sources (slug, name, platform) VALUES
  ('meta_ads', 'Meta Ads', 'meta_ads'),
  ('google_ads', 'Google Ads', 'google_ads'),
  ('website', 'Website', 'website'),
  ('organic', 'Organic', 'organic'),
  ('manual', 'Manual Entry', 'manual'),
  ('referral', 'Referral', 'other'),
  ('walk_in', 'Walk-in', 'other'),
  ('whatsapp', 'WhatsApp', 'other')
ON CONFLICT (slug) DO NOTHING;

-- 3. Extend Campaigns for Meta/Google/Website/Organic/Manual attribution & metrics
ALTER TABLE public.campaigns
  DROP CONSTRAINT IF EXISTS campaigns_channel_check;

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'manual'
    CHECK (platform IN ('meta_ads', 'google_ads', 'website', 'organic', 'manual')),
  ADD COLUMN IF NOT EXISTS external_campaign_id TEXT,
  ADD COLUMN IF NOT EXISTS adset_name TEXT,
  ADD COLUMN IF NOT EXISTS external_adset_id TEXT,
  ADD COLUMN IF NOT EXISTS ad_name TEXT,
  ADD COLUMN IF NOT EXISTS external_ad_id TEXT,
  ADD COLUMN IF NOT EXISTS spend_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (spend_inr >= 0),
  ADD COLUMN IF NOT EXISTS sync_source TEXT NOT NULL DEFAULT 'manual'
    CHECK (sync_source IN ('manual', 'meta_graph_api', 'google_ads_api')),
  ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_channel_check
    CHECK (channel IN ('meta_ads', 'google_ads', 'website', 'organic', 'manual', 'instagram', 'linkedin', 'referral', 'walk_in', 'webinar', 'college_seminar', 'other'));

CREATE INDEX IF NOT EXISTS idx_campaigns_platform ON public.campaigns(platform);
CREATE INDEX IF NOT EXISTS idx_campaigns_external_id ON public.campaigns(external_campaign_id)
  WHERE external_campaign_id IS NOT NULL;

-- 4. Lead code sequence & Leads table enhancements
CREATE SEQUENCE IF NOT EXISTS public.lead_code_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_lead_code()
RETURNS TEXT
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT 'LD-' || to_char(timezone('Asia/Kolkata', now()), 'YYYY') || '-' ||
         lpad(nextval('public.lead_code_seq')::text, 4, '0');
$$;

ALTER TABLE public.leads
  DROP CONSTRAINT IF EXISTS leads_stage_check,
  DROP CONSTRAINT IF EXISTS leads_source_check;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS lead_code TEXT UNIQUE DEFAULT public.generate_lead_code(),
  ADD COLUMN IF NOT EXISTS phone_normalized TEXT,
  ADD COLUMN IF NOT EXISTS source_id UUID REFERENCES public.lead_sources(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS initial_campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS initial_source_id UUID REFERENCES public.lead_sources(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS adset_name TEXT,
  ADD COLUMN IF NOT EXISTS ad_name TEXT,
  ADD COLUMN IF NOT EXISTS external_lead_id TEXT,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

ALTER TABLE public.leads
  ALTER COLUMN stage SET DEFAULT 'new_lead',
  ADD CONSTRAINT leads_stage_check CHECK (
    stage IN (
      'new_lead',
      'assigned',
      'contacted',
      'pitched',
      'interested',
      'follow_up',
      'not_interested',
      'rnr',
      'enrolled',
      'lost'
    )
  ),
  ADD CONSTRAINT leads_source_check CHECK (
    source IN (
      'meta_ads',
      'google_ads',
      'website',
      'organic',
      'manual',
      'instagram',
      'linkedin',
      'walk_in',
      'referral',
      'whatsapp',
      'phone',
      'other'
    )
  );

-- Backfill safety for any existing leads (0 currently)
UPDATE public.leads
SET
  lead_code = COALESCE(lead_code, public.generate_lead_code()),
  phone_normalized = COALESCE(phone_normalized, public.normalize_indian_phone(phone)),
  initial_campaign_id = COALESCE(initial_campaign_id, campaign_id),
  initial_source_id = COALESCE(initial_source_id, source_id);

ALTER TABLE public.leads
  ALTER COLUMN lead_code SET NOT NULL;

-- Trigger to keep phone_normalized synced & preserve original campaign/source attribution
CREATE OR REPLACE FUNCTION public.leads_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.phone_normalized := public.normalize_indian_phone(NEW.phone);

  IF TG_OP = 'INSERT' THEN
    IF NEW.lead_code IS NULL THEN
      NEW.lead_code := public.generate_lead_code();
    END IF;
    IF NEW.initial_campaign_id IS NULL THEN
      NEW.initial_campaign_id := NEW.campaign_id;
    END IF;
    IF NEW.initial_source_id IS NULL THEN
      NEW.initial_source_id := NEW.source_id;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Preserve original attribution once recorded
    IF OLD.initial_campaign_id IS NOT NULL THEN
      NEW.initial_campaign_id := OLD.initial_campaign_id;
    END IF;
    IF OLD.initial_source_id IS NOT NULL THEN
      NEW.initial_source_id := OLD.initial_source_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_before_write ON public.leads;
CREATE TRIGGER trg_leads_before_write
  BEFORE INSERT OR UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.leads_before_write();

-- Duplicate prevention & lookup indexes
CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_phone_normalized_active
  ON public.leads(phone_normalized)
  WHERE is_archived = false AND phone_normalized IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_external_lead_id
  ON public.leads(external_lead_id)
  WHERE external_lead_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_converted_student
  ON public.leads(converted_student_id)
  WHERE converted_student_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_lead_id
  ON public.students(lead_id)
  WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_leads_source_id ON public.leads(source_id);
CREATE INDEX IF NOT EXISTS idx_leads_initial_campaign_id ON public.leads(initial_campaign_id);
CREATE INDEX IF NOT EXISTS idx_leads_is_archived_created ON public.leads(is_archived, created_at DESC);

-- 5. Follow-up enhancements (reminders, reschedule link, idempotency)
ALTER TABLE public.follow_ups
  ADD COLUMN IF NOT EXISTS reminder_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rescheduled_from_id UUID REFERENCES public.follow_ups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_follow_ups_idempotency_key
  ON public.follow_ups(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_follow_ups_reminder_at
  ON public.follow_ups(reminder_at)
  WHERE status = 'pending' AND reminder_at IS NOT NULL;

-- 6. Lead Stage History, Lead Assignment History, Lead Activities, and Import Jobs
CREATE TABLE public.lead_stage_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  from_stage TEXT,
  to_stage TEXT NOT NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_lead_stage_history_lead_created ON public.lead_stage_history(lead_id, created_at DESC);
CREATE INDEX idx_lead_stage_history_changed_by ON public.lead_stage_history(changed_by);

CREATE TABLE public.lead_assignment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  from_assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_lead_assignment_history_lead ON public.lead_assignment_history(lead_id, created_at DESC);
CREATE INDEX idx_lead_assignment_history_to ON public.lead_assignment_history(to_assigned_to);

CREATE TABLE public.lead_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  activity_type TEXT NOT NULL CHECK (
    activity_type IN ('created', 'note', 'call', 'stage_change', 'assignment', 'followup', 'import', 'conversion', 'archived', 'updated')
  ),
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_lead_activities_lead_created ON public.lead_activities(lead_id, created_at DESC);
CREATE INDEX idx_lead_activities_actor ON public.lead_activities(actor_id);

CREATE TABLE public.crm_import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  filename TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  total_rows INTEGER NOT NULL CHECK (total_rows >= 0),
  inserted_rows INTEGER NOT NULL DEFAULT 0 CHECK (inserted_rows >= 0),
  skipped_duplicates INTEGER NOT NULL DEFAULT 0 CHECK (skipped_duplicates >= 0),
  error_rows INTEGER NOT NULL DEFAULT 0 CHECK (error_rows >= 0),
  imported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_crm_import_jobs_imported_by ON public.crm_import_jobs(imported_by, created_at DESC);

-- 7. Security Invoker Campaign Metrics View (INR precision, respects RLS)
CREATE OR REPLACE VIEW public.campaign_metrics_v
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
  c.budget_inr,
  c.spend_inr,
  c.start_date,
  c.end_date,
  c.status,
  c.sync_source,
  c.last_synced_at,
  c.created_at,
  COUNT(l.id) FILTER (WHERE l.is_archived = false) AS leads_generated,
  COUNT(l.id) FILTER (WHERE l.is_archived = false AND l.stage = 'enrolled') AS admissions_count,
  CASE
    WHEN COUNT(l.id) FILTER (WHERE l.is_archived = false) > 0
      THEN ROUND(c.spend_inr / COUNT(l.id) FILTER (WHERE l.is_archived = false), 2)
    ELSE 0::numeric(12, 2)
  END AS cost_per_lead_inr,
  CASE
    WHEN COUNT(l.id) FILTER (WHERE l.is_archived = false AND l.stage = 'enrolled') > 0
      THEN ROUND(c.spend_inr / COUNT(l.id) FILTER (WHERE l.is_archived = false AND l.stage = 'enrolled'), 2)
    ELSE 0::numeric(12, 2)
  END AS cost_per_admission_inr,
  CASE
    WHEN COUNT(l.id) FILTER (WHERE l.is_archived = false) > 0
      THEN ROUND(
        (COUNT(l.id) FILTER (WHERE l.is_archived = false AND l.stage = 'enrolled')::numeric
          / COUNT(l.id) FILTER (WHERE l.is_archived = false)::numeric) * 100,
        2
      )
    ELSE 0::numeric(5, 2)
  END AS conversion_rate_pct
FROM public.campaigns c
LEFT JOIN public.leads l
  ON l.initial_campaign_id = c.id
GROUP BY c.id;

-- 8. RBAC Permissions & Team Manager Role
INSERT INTO public.roles (slug, name, description, is_system) VALUES
  ('team_manager', 'Team Manager', 'CRM & academic team lead with visibility across team leads, pipeline, follow-ups, and reports', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.permissions (module, action, code, description) VALUES
  ('crm', 'leads.view', 'crm.leads.view', 'View assigned or owned CRM leads'),
  ('crm', 'leads.view_all', 'crm.leads.view_all', 'View all team CRM leads'),
  ('crm', 'leads.create', 'crm.leads.create', 'Create new CRM leads and import CSV/Excel'),
  ('crm', 'leads.edit', 'crm.leads.edit', 'Edit assigned or owned CRM leads'),
  ('crm', 'leads.edit_all', 'crm.leads.edit_all', 'Edit all team CRM leads'),
  ('crm', 'leads.delete', 'crm.leads.delete', 'Archive or delete CRM leads'),
  ('crm', 'leads.assign', 'crm.leads.assign', 'Assign or reassign leads to counsellors'),
  ('crm', 'pipeline.view', 'crm.pipeline.view', 'View sales pipeline Kanban board'),
  ('crm', 'pipeline.manage', 'crm.pipeline.manage', 'Move leads across sales pipeline stages'),
  ('crm', 'followups.view', 'crm.followups.view', 'View follow-ups and callback reminders'),
  ('crm', 'followups.manage', 'crm.followups.manage', 'Schedule, complete, and reschedule follow-ups'),
  ('crm', 'campaigns.view', 'crm.campaigns.view', 'View marketing campaigns and ROI metrics'),
  ('crm', 'campaigns.manage', 'crm.campaigns.manage', 'Create and manage marketing campaigns'),
  ('crm', 'reports.view', 'crm.reports.view', 'View CRM analytics dashboard and breakdowns')
ON CONFLICT (code) DO NOTHING;

-- Grant all new permissions to super_admin & admin
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code LIKE 'crm.%'
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;

-- Grant team_manager permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard:read', 'reports:read', 'reports:export',
  'crm:read', 'crm:read_all', 'crm:create', 'crm:update', 'crm:update_all', 'crm:campaigns_manage', 'crm:export',
  'crm.leads.view', 'crm.leads.view_all', 'crm.leads.create', 'crm.leads.edit', 'crm.leads.edit_all', 'crm.leads.assign',
  'crm.pipeline.view', 'crm.pipeline.manage',
  'crm.followups.view', 'crm.followups.manage',
  'crm.campaigns.view', 'crm.campaigns.manage',
  'crm.reports.view',
  'students:read', 'students:create', 'academics:read', 'attendance:read', 'users:read'
)
WHERE r.slug = 'team_manager'
ON CONFLICT DO NOTHING;

-- Grant counselor permissions (strictly assigned/created leads unless granted view_all)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'crm.leads.view', 'crm.leads.create', 'crm.leads.edit',
  'crm.pipeline.view', 'crm.pipeline.manage',
  'crm.followups.view', 'crm.followups.manage',
  'crm.campaigns.view', 'crm.reports.view'
)
WHERE r.slug = 'counselor'
ON CONFLICT DO NOTHING;

-- Grant accountant & viewer read-only CRM permissions
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN ('crm.leads.view', 'crm.campaigns.view', 'crm.reports.view')
WHERE r.slug = 'accountant'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN ('crm.leads.view', 'crm.pipeline.view', 'crm.campaigns.view')
WHERE r.slug = 'viewer'
ON CONFLICT DO NOTHING;

-- 9. Enable RLS & harden policies across CRM tables
ALTER TABLE public.lead_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_assignment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_import_jobs ENABLE ROW LEVEL SECURITY;

-- lead_sources
CREATE POLICY "lead_sources_select_active"
  ON public.lead_sources FOR SELECT TO authenticated
  USING (private.is_active_user());

CREATE POLICY "lead_sources_insert"
  ON public.lead_sources FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('crm.campaigns.manage') OR private.has_permission('crm:campaigns_manage'));

CREATE POLICY "lead_sources_update"
  ON public.lead_sources FOR UPDATE TO authenticated
  USING (private.has_permission('crm.campaigns.manage') OR private.has_permission('crm:campaigns_manage'))
  WITH CHECK (private.has_permission('crm.campaigns.manage') OR private.has_permission('crm:campaigns_manage'));

CREATE POLICY "lead_sources_delete"
  ON public.lead_sources FOR DELETE TO authenticated
  USING (private.has_permission('crm.campaigns.manage') OR private.has_permission('crm:campaigns_manage'));

-- Drop old policies on campaigns, leads, follow_ups and recreate with dual support + strict ownership
DROP POLICY IF EXISTS "campaigns_select" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_insert" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_update" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_delete" ON public.campaigns;

CREATE POLICY "campaigns_select"
  ON public.campaigns FOR SELECT TO authenticated
  USING (
    private.has_permission('crm.campaigns.view')
    OR private.has_permission('crm:read')
  );

CREATE POLICY "campaigns_insert"
  ON public.campaigns FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('crm.campaigns.manage')
    OR private.has_permission('crm:campaigns_manage')
  );

CREATE POLICY "campaigns_update"
  ON public.campaigns FOR UPDATE TO authenticated
  USING (
    private.has_permission('crm.campaigns.manage')
    OR private.has_permission('crm:campaigns_manage')
  )
  WITH CHECK (
    private.has_permission('crm.campaigns.manage')
    OR private.has_permission('crm:campaigns_manage')
  );

CREATE POLICY "campaigns_delete"
  ON public.campaigns FOR DELETE TO authenticated
  USING (
    private.has_permission('crm.leads.delete')
    OR private.has_permission('crm:delete')
  );

-- leads policies (Counsellors see only assigned leads, or unassigned leads they created themselves)
DROP POLICY IF EXISTS "leads_select" ON public.leads;
DROP POLICY IF EXISTS "leads_insert" ON public.leads;
DROP POLICY IF EXISTS "leads_update" ON public.leads;
DROP POLICY IF EXISTS "leads_delete" ON public.leads;

CREATE POLICY "leads_select"
  ON public.leads FOR SELECT TO authenticated
  USING (
    private.has_permission('crm.leads.view_all')
    OR private.has_permission('crm:read_all')
    OR (
      (private.has_permission('crm.leads.view') OR private.has_permission('crm:read'))
      AND (
        assigned_to = (SELECT auth.uid())
        OR (assigned_to IS NULL AND created_by = (SELECT auth.uid()))
      )
    )
  );

CREATE POLICY "leads_insert"
  ON public.leads FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('crm.leads.create')
    OR private.has_permission('crm:create')
  );

CREATE POLICY "leads_update"
  ON public.leads FOR UPDATE TO authenticated
  USING (
    private.has_permission('crm.leads.edit_all')
    OR private.has_permission('crm:update_all')
    OR (
      (
        private.has_permission('crm.leads.edit')
        OR private.has_permission('crm.pipeline.manage')
        OR private.has_permission('crm:update')
      )
      AND (
        assigned_to = (SELECT auth.uid())
        OR (assigned_to IS NULL AND created_by = (SELECT auth.uid()))
      )
    )
  )
  WITH CHECK (
    private.has_permission('crm.leads.edit_all')
    OR private.has_permission('crm:update_all')
    OR (
      (
        private.has_permission('crm.leads.edit')
        OR private.has_permission('crm.pipeline.manage')
        OR private.has_permission('crm:update')
      )
      AND (
        assigned_to = (SELECT auth.uid())
        OR (assigned_to IS NULL AND created_by = (SELECT auth.uid()))
      )
    )
  );

CREATE POLICY "leads_delete"
  ON public.leads FOR DELETE TO authenticated
  USING (
    private.has_permission('crm.leads.delete')
    OR private.has_permission('crm:delete')
  );

-- follow_ups policies
DROP POLICY IF EXISTS "follow_ups_select" ON public.follow_ups;
DROP POLICY IF EXISTS "follow_ups_insert" ON public.follow_ups;
DROP POLICY IF EXISTS "follow_ups_update" ON public.follow_ups;
DROP POLICY IF EXISTS "follow_ups_delete" ON public.follow_ups;

CREATE POLICY "follow_ups_select"
  ON public.follow_ups FOR SELECT TO authenticated
  USING (
    private.has_permission('crm.leads.view_all')
    OR private.has_permission('crm:read_all')
    OR (
      (private.has_permission('crm.followups.view') OR private.has_permission('crm:read'))
      AND (
        assigned_to = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.leads l
          WHERE l.id = follow_ups.lead_id
            AND l.assigned_to = (SELECT auth.uid())
        )
      )
    )
  );

CREATE POLICY "follow_ups_insert"
  ON public.follow_ups FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('crm.followups.manage')
    OR private.has_permission('crm:create')
  );

CREATE POLICY "follow_ups_update"
  ON public.follow_ups FOR UPDATE TO authenticated
  USING (
    private.has_permission('crm.leads.edit_all')
    OR private.has_permission('crm:update_all')
    OR (
      (private.has_permission('crm.followups.manage') OR private.has_permission('crm:update'))
      AND assigned_to = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    private.has_permission('crm.leads.edit_all')
    OR private.has_permission('crm:update_all')
    OR (
      (private.has_permission('crm.followups.manage') OR private.has_permission('crm:update'))
      AND assigned_to = (SELECT auth.uid())
    )
  );

CREATE POLICY "follow_ups_delete"
  ON public.follow_ups FOR DELETE TO authenticated
  USING (
    private.has_permission('crm.leads.delete')
    OR private.has_permission('crm:delete')
  );

-- History & Activity RLS (inherits lead access)
CREATE POLICY "lead_stage_history_select"
  ON public.lead_stage_history FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.leads l WHERE l.id = lead_stage_history.lead_id
    )
  );

CREATE POLICY "lead_stage_history_insert"
  ON public.lead_stage_history FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('crm.pipeline.manage') OR private.has_permission('crm.leads.create') OR private.has_permission('crm:update'))
    AND EXISTS (
      SELECT 1 FROM public.leads l WHERE l.id = lead_stage_history.lead_id
    )
  );

CREATE POLICY "lead_assignment_history_select"
  ON public.lead_assignment_history FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.leads l WHERE l.id = lead_assignment_history.lead_id
    )
  );

CREATE POLICY "lead_assignment_history_insert"
  ON public.lead_assignment_history FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('crm.leads.assign') OR private.has_permission('crm.leads.create') OR private.has_permission('crm:create'))
    AND EXISTS (
      SELECT 1 FROM public.leads l WHERE l.id = lead_assignment_history.lead_id
    )
  );

CREATE POLICY "lead_activities_select"
  ON public.lead_activities FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.leads l WHERE l.id = lead_activities.lead_id
    )
  );

CREATE POLICY "lead_activities_insert"
  ON public.lead_activities FOR INSERT TO authenticated
  WITH CHECK (
    private.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.leads l WHERE l.id = lead_activities.lead_id
    )
  );

CREATE POLICY "crm_import_jobs_select"
  ON public.crm_import_jobs FOR SELECT TO authenticated
  USING (
    private.has_permission('crm.leads.view_all')
    OR imported_by = (SELECT auth.uid())
  );

CREATE POLICY "crm_import_jobs_insert"
  ON public.crm_import_jobs FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('crm.leads.create')
    OR private.has_permission('crm:create')
  );

-- 10. Atomic Transactional RPCs (SECURITY INVOKER — executes with caller's RLS)

CREATE OR REPLACE FUNCTION public.transition_lead_stage_tx(
  p_lead_id UUID,
  p_to_stage TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS public.leads
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_lead public.leads;
  v_old_stage TEXT;
BEGIN
  IF NOT (private.has_permission('crm.pipeline.manage') OR private.has_permission('crm.leads.edit_all') OR private.has_permission('crm:update')) THEN
    RAISE EXCEPTION 'Missing permission to change pipeline stage';
  END IF;

  SELECT * INTO v_lead
  FROM public.leads
  WHERE id = p_lead_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead not found or not accessible';
  END IF;

  v_old_stage := v_lead.stage;
  IF v_old_stage = p_to_stage THEN
    RETURN v_lead;
  END IF;

  UPDATE public.leads
  SET
    stage = p_to_stage,
    lost_reason = CASE WHEN p_to_stage = 'lost' THEN COALESCE(p_reason, lost_reason) ELSE lost_reason END
  WHERE id = p_lead_id
  RETURNING * INTO v_lead;

  INSERT INTO public.lead_stage_history (lead_id, from_stage, to_stage, changed_by, reason)
  VALUES (p_lead_id, v_old_stage, p_to_stage, (SELECT auth.uid()), p_reason);

  INSERT INTO public.lead_activities (lead_id, actor_id, activity_type, summary, metadata)
  VALUES (
    p_lead_id,
    (SELECT auth.uid()),
    'stage_change',
    format('Moved stage from %s to %s', v_old_stage, p_to_stage),
    jsonb_build_object('from_stage', v_old_stage, 'to_stage', p_to_stage, 'reason', p_reason)
  );

  RETURN v_lead;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_lead_tx(
  p_lead_id UUID,
  p_to_assigned_to UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS public.leads
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_lead public.leads;
  v_old_assigned UUID;
BEGIN
  IF NOT (private.has_permission('crm.leads.assign') OR private.has_permission('crm:update_all')) THEN
    RAISE EXCEPTION 'Missing permission to assign leads';
  END IF;

  SELECT * INTO v_lead
  FROM public.leads
  WHERE id = p_lead_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead not found';
  END IF;

  v_old_assigned := v_lead.assigned_to;

  UPDATE public.leads
  SET
    assigned_to = p_to_assigned_to,
    stage = CASE WHEN stage = 'new_lead' AND p_to_assigned_to IS NOT NULL THEN 'assigned' ELSE stage END
  WHERE id = p_lead_id
  RETURNING * INTO v_lead;

  INSERT INTO public.lead_assignment_history (lead_id, from_assigned_to, to_assigned_to, assigned_by, reason)
  VALUES (p_lead_id, v_old_assigned, p_to_assigned_to, (SELECT auth.uid()), p_reason);

  INSERT INTO public.lead_activities (lead_id, actor_id, activity_type, summary, metadata)
  VALUES (
    p_lead_id,
    (SELECT auth.uid()),
    'assignment',
    'Updated lead counsellor assignment',
    jsonb_build_object('from_assigned_to', v_old_assigned, 'to_assigned_to', p_to_assigned_to, 'reason', p_reason)
  );

  RETURN v_lead;
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_followup_tx(
  p_followup_id UUID,
  p_next_scheduled_at TIMESTAMPTZ,
  p_next_reminder_at TIMESTAMPTZ DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.follow_ups
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_old public.follow_ups;
  v_new public.follow_ups;
BEGIN
  IF NOT (private.has_permission('crm.followups.manage') OR private.has_permission('crm:update')) THEN
    RAISE EXCEPTION 'Missing permission to reschedule follow-ups';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_new FROM public.follow_ups WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_new;
    END IF;
  END IF;

  SELECT * INTO v_old
  FROM public.follow_ups
  WHERE id = p_followup_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Follow-up not found or not accessible';
  END IF;

  UPDATE public.follow_ups
  SET status = 'rescheduled'
  WHERE id = p_followup_id;

  INSERT INTO public.follow_ups (
    lead_id,
    assigned_to,
    scheduled_at,
    reminder_at,
    channel,
    status,
    notes,
    rescheduled_from_id,
    idempotency_key,
    created_by
  ) VALUES (
    v_old.lead_id,
    v_old.assigned_to,
    p_next_scheduled_at,
    p_next_reminder_at,
    v_old.channel,
    'pending',
    COALESCE(p_notes, v_old.notes),
    v_old.id,
    p_idempotency_key,
    (SELECT auth.uid())
  )
  RETURNING * INTO v_new;

  INSERT INTO public.lead_activities (lead_id, actor_id, activity_type, summary, metadata)
  VALUES (
    v_old.lead_id,
    (SELECT auth.uid()),
    'followup',
    'Follow-up rescheduled',
    jsonb_build_object('previous_id', v_old.id, 'new_id', v_new.id, 'scheduled_at', p_next_scheduled_at)
  );

  RETURN v_new;
END;
$$;
