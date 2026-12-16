-- Migration 0002: CRM, Campaigns, Leads, Pipeline, and Follow-ups

-- 1. Marketing Campaigns
CREATE TABLE public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('meta_ads', 'google_ads', 'instagram', 'linkedin', 'referral', 'walk_in', 'webinar', 'college_seminar', 'other')),
  utm_source TEXT,
  utm_campaign TEXT,
  budget_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (budget_inr >= 0),
  start_date DATE NOT NULL,
  end_date DATE,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'paused', 'completed')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX idx_campaigns_status ON public.campaigns(status);
CREATE INDEX idx_campaigns_dates ON public.campaigns(start_date, end_date);

CREATE TRIGGER trg_campaigns_updated_at
  BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Leads (note: interested_course_id and converted_student_id linked after academics migration or nullable UUIDs with FK added in 0003)
CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  city TEXT,
  source TEXT NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'meta_ads', 'google_ads', 'walk_in', 'referral', 'whatsapp', 'phone', 'other')),
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  interested_course_id UUID,
  stage TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new', 'contacted', 'qualified', 'counseling_scheduled', 'proposal_sent', 'won', 'lost')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  expected_value_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (expected_value_inr >= 0),
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  lost_reason TEXT,
  notes TEXT,
  converted_student_id UUID,
  converted_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_leads_stage ON public.leads(stage);
CREATE INDEX idx_leads_assigned_to ON public.leads(assigned_to);
CREATE INDEX idx_leads_campaign_id ON public.leads(campaign_id);
CREATE INDEX idx_leads_created_at ON public.leads(created_at DESC);
CREATE INDEX idx_leads_phone ON public.leads(phone);

CREATE TRIGGER trg_leads_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Follow-ups
CREATE TABLE public.follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  assigned_to UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  scheduled_at TIMESTAMPTZ NOT NULL,
  channel TEXT NOT NULL DEFAULT 'call' CHECK (channel IN ('call', 'whatsapp', 'email', 'in_person', 'video')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'missed', 'rescheduled', 'cancelled')),
  outcome TEXT,
  notes TEXT,
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_follow_ups_lead_id ON public.follow_ups(lead_id);
CREATE INDEX idx_follow_ups_assigned_status_sched ON public.follow_ups(assigned_to, status, scheduled_at);

CREATE TRIGGER trg_follow_ups_updated_at
  BEFORE UPDATE ON public.follow_ups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;

-- RLS: campaigns
CREATE POLICY "campaigns_select"
  ON public.campaigns FOR SELECT TO authenticated
  USING (private.has_permission('crm:read'));

CREATE POLICY "campaigns_insert"
  ON public.campaigns FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('crm:campaigns_manage'));

CREATE POLICY "campaigns_update"
  ON public.campaigns FOR UPDATE TO authenticated
  USING (private.has_permission('crm:campaigns_manage'))
  WITH CHECK (private.has_permission('crm:campaigns_manage'));

CREATE POLICY "campaigns_delete"
  ON public.campaigns FOR DELETE TO authenticated
  USING (private.has_permission('crm:delete'));

-- RLS: leads
CREATE POLICY "leads_select"
  ON public.leads FOR SELECT TO authenticated
  USING (
    private.has_permission('crm:read_all')
    OR (private.has_permission('crm:read') AND (assigned_to = (SELECT auth.uid()) OR assigned_to IS NULL OR created_by = (SELECT auth.uid())))
  );

CREATE POLICY "leads_insert"
  ON public.leads FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('crm:create'));

CREATE POLICY "leads_update"
  ON public.leads FOR UPDATE TO authenticated
  USING (
    private.has_permission('crm:update_all')
    OR (private.has_permission('crm:update') AND (assigned_to = (SELECT auth.uid()) OR created_by = (SELECT auth.uid())))
  )
  WITH CHECK (
    private.has_permission('crm:update_all')
    OR (private.has_permission('crm:update') AND (assigned_to = (SELECT auth.uid()) OR created_by = (SELECT auth.uid())))
  );

CREATE POLICY "leads_delete"
  ON public.leads FOR DELETE TO authenticated
  USING (private.has_permission('crm:delete'));

-- RLS: follow_ups
CREATE POLICY "follow_ups_select"
  ON public.follow_ups FOR SELECT TO authenticated
  USING (
    private.has_permission('crm:read_all')
    OR (private.has_permission('crm:read') AND assigned_to = (SELECT auth.uid()))
  );

CREATE POLICY "follow_ups_insert"
  ON public.follow_ups FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('crm:create'));

CREATE POLICY "follow_ups_update"
  ON public.follow_ups FOR UPDATE TO authenticated
  USING (
    private.has_permission('crm:update_all')
    OR (private.has_permission('crm:update') AND assigned_to = (SELECT auth.uid()))
  )
  WITH CHECK (
    private.has_permission('crm:update_all')
    OR (private.has_permission('crm:update') AND assigned_to = (SELECT auth.uid()))
  );

CREATE POLICY "follow_ups_delete"
  ON public.follow_ups FOR DELETE TO authenticated
  USING (private.has_permission('crm:delete'));
