-- Migration 0006: Inventory & Assets, Placement Management, and n8n Automation

-- 1. Assets
CREATE TABLE public.assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_tag TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('laptop', 'desktop', 'projector', 'networking', 'furniture', 'software_license', 'camera_av', 'other')),
  serial_number TEXT UNIQUE,
  purchase_date DATE,
  purchase_cost_inr NUMERIC(12, 2) CHECK (purchase_cost_inr IS NULL OR purchase_cost_inr >= 0),
  warranty_expiry DATE,
  condition TEXT NOT NULL DEFAULT 'good' CHECK (condition IN ('new', 'good', 'fair', 'needs_repair', 'retired')),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'allocated', 'maintenance', 'disposed')),
  location TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_assets_status_category ON public.assets(status, category);

CREATE TRIGGER trg_assets_updated_at
  BEFORE UPDATE ON public.assets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Asset Allocations
CREATE TABLE public.asset_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  assigned_to UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  allocated_on DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  returned_on DATE,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (returned_on IS NULL OR returned_on >= allocated_on)
);

CREATE INDEX idx_asset_allocations_asset_id ON public.asset_allocations(asset_id);
CREATE INDEX idx_asset_allocations_assigned_to ON public.asset_allocations(assigned_to);

CREATE TRIGGER trg_asset_allocations_updated_at
  BEFORE UPDATE ON public.asset_allocations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Hiring Partner Companies
CREATE TABLE public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  industry TEXT,
  website TEXT,
  contact_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  city TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'blacklisted')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_companies_status ON public.companies(status);

CREATE TRIGGER trg_companies_updated_at
  BEFORE UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Job Drives
CREATE TABLE public.job_drives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  role_type TEXT NOT NULL DEFAULT 'full_time' CHECK (role_type IN ('full_time', 'internship', 'contract', 'apprenticeship')),
  package_lpa NUMERIC(6, 2) CHECK (package_lpa IS NULL OR package_lpa >= 0),
  location TEXT,
  drive_date DATE,
  openings INTEGER CHECK (openings IS NULL OR openings > 0),
  eligibility_notes TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('draft', 'open', 'interviewing', 'closed', 'cancelled')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_job_drives_company_status ON public.job_drives(company_id, status);

CREATE TRIGGER trg_job_drives_updated_at
  BEFORE UPDATE ON public.job_drives
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Placement Applications
CREATE TABLE public.placement_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_drive_id UUID NOT NULL REFERENCES public.job_drives(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  stage TEXT NOT NULL DEFAULT 'applied' CHECK (stage IN ('applied', 'shortlisted', 'interview_scheduled', 'offered', 'joined', 'rejected', 'withdrawn')),
  offer_ctc_lpa NUMERIC(6, 2) CHECK (offer_ctc_lpa IS NULL OR offer_ctc_lpa >= 0),
  remarks TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (job_drive_id, student_id)
);

CREATE INDEX idx_placement_applications_student ON public.placement_applications(student_id);
CREATE INDEX idx_placement_applications_stage ON public.placement_applications(stage);

CREATE TRIGGER trg_placement_applications_updated_at
  BEFORE UPDATE ON public.placement_applications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Webhook Subscriptions (n8n)
CREATE TABLE public.webhook_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  event_name TEXT NOT NULL,
  target_url TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_webhook_subscriptions_event_active ON public.webhook_subscriptions(event_name, is_active);

CREATE TRIGGER trg_webhook_subscriptions_updated_at
  BEFORE UPDATE ON public.webhook_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Automation Logs
CREATE TABLE public.automation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id UUID REFERENCES public.webhook_subscriptions(id) ON DELETE SET NULL,
  event_name TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status_code INTEGER,
  success BOOLEAN NOT NULL DEFAULT false,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_automation_logs_created ON public.automation_logs(created_at DESC);

-- Enable RLS
ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_drives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_logs ENABLE ROW LEVEL SECURITY;

-- RLS: assets & allocations
CREATE POLICY "assets_select"
  ON public.assets FOR SELECT TO authenticated
  USING (private.has_permission('inventory:read'));

CREATE POLICY "assets_insert"
  ON public.assets FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('inventory:create'));

CREATE POLICY "assets_update"
  ON public.assets FOR UPDATE TO authenticated
  USING (private.has_permission('inventory:update'))
  WITH CHECK (private.has_permission('inventory:update'));

CREATE POLICY "assets_delete"
  ON public.assets FOR DELETE TO authenticated
  USING (private.has_permission('inventory:delete'));

CREATE POLICY "asset_allocations_select"
  ON public.asset_allocations FOR SELECT TO authenticated
  USING (
    private.has_permission('inventory:read')
    OR assigned_to = (SELECT auth.uid())
  );

CREATE POLICY "asset_allocations_insert"
  ON public.asset_allocations FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('inventory:update'));

CREATE POLICY "asset_allocations_update"
  ON public.asset_allocations FOR UPDATE TO authenticated
  USING (private.has_permission('inventory:update'))
  WITH CHECK (private.has_permission('inventory:update'));

CREATE POLICY "asset_allocations_delete"
  ON public.asset_allocations FOR DELETE TO authenticated
  USING (private.has_permission('inventory:delete'));

-- RLS: placement
CREATE POLICY "companies_select"
  ON public.companies FOR SELECT TO authenticated
  USING (private.has_permission('placement:read'));

CREATE POLICY "companies_insert"
  ON public.companies FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('placement:create'));

CREATE POLICY "companies_update"
  ON public.companies FOR UPDATE TO authenticated
  USING (private.has_permission('placement:update'))
  WITH CHECK (private.has_permission('placement:update'));

CREATE POLICY "companies_delete"
  ON public.companies FOR DELETE TO authenticated
  USING (private.has_permission('placement:delete'));

CREATE POLICY "job_drives_select"
  ON public.job_drives FOR SELECT TO authenticated
  USING (private.has_permission('placement:read'));

CREATE POLICY "job_drives_insert"
  ON public.job_drives FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('placement:create'));

CREATE POLICY "job_drives_update"
  ON public.job_drives FOR UPDATE TO authenticated
  USING (private.has_permission('placement:update'))
  WITH CHECK (private.has_permission('placement:update'));

CREATE POLICY "job_drives_delete"
  ON public.job_drives FOR DELETE TO authenticated
  USING (private.has_permission('placement:delete'));

CREATE POLICY "placement_applications_select"
  ON public.placement_applications FOR SELECT TO authenticated
  USING (private.has_permission('placement:read'));

CREATE POLICY "placement_applications_insert"
  ON public.placement_applications FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('placement:create'));

CREATE POLICY "placement_applications_update"
  ON public.placement_applications FOR UPDATE TO authenticated
  USING (private.has_permission('placement:update'))
  WITH CHECK (private.has_permission('placement:update'));

CREATE POLICY "placement_applications_delete"
  ON public.placement_applications FOR DELETE TO authenticated
  USING (private.has_permission('placement:delete'));

-- RLS: automation
CREATE POLICY "webhook_subscriptions_select"
  ON public.webhook_subscriptions FOR SELECT TO authenticated
  USING (private.has_permission('automation:manage'));

CREATE POLICY "webhook_subscriptions_insert"
  ON public.webhook_subscriptions FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('automation:manage'));

CREATE POLICY "webhook_subscriptions_update"
  ON public.webhook_subscriptions FOR UPDATE TO authenticated
  USING (private.has_permission('automation:manage'))
  WITH CHECK (private.has_permission('automation:manage'));

CREATE POLICY "webhook_subscriptions_delete"
  ON public.webhook_subscriptions FOR DELETE TO authenticated
  USING (private.has_permission('automation:manage'));

CREATE POLICY "automation_logs_select"
  ON public.automation_logs FOR SELECT TO authenticated
  USING (private.has_permission('automation:manage'));
