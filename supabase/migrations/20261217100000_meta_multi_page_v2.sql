-- EndowIT OS: Multi-Page & Multi-Ad-Account Meta Ads Integration
-- Forward-only migration: adds public.meta_pages and page_id tracking on marketing_webhook_events

CREATE TABLE IF NOT EXISTS public.meta_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id TEXT NOT NULL UNIQUE,
  page_name TEXT NOT NULL,
  page_access_token_encrypted TEXT,
  token_last4 TEXT,
  token_expires_at TIMESTAMPTZ,
  ad_account_ids TEXT[] NOT NULL DEFAULT '{}'::TEXT[],
  is_active BOOLEAN NOT NULL DEFAULT true,
  connection_status TEXT NOT NULL DEFAULT 'disconnected'
    CHECK (connection_status IN ('connected', 'disconnected', 'error', 'token_expired')),
  webhook_subscription_status TEXT NOT NULL DEFAULT 'unsubscribed'
    CHECK (webhook_subscription_status IN ('subscribed', 'unsubscribed', 'error')),
  last_webhook_at TIMESTAMPTZ,
  last_tested_at TIMESTAMPTZ,
  last_error TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_pages_active ON public.meta_pages (is_active);

DROP TRIGGER IF EXISTS trg_meta_pages_updated_at ON public.meta_pages;
CREATE TRIGGER trg_meta_pages_updated_at
  BEFORE UPDATE ON public.meta_pages
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.meta_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS meta_pages_select ON public.meta_pages;
CREATE POLICY meta_pages_select ON public.meta_pages
  FOR SELECT TO authenticated
  USING (
    private.has_permission('settings.integrations.view')
    OR private.has_permission('marketing.integrations.view')
    OR private.has_permission('settings:manage_roles')
  );

DROP POLICY IF EXISTS meta_pages_manage ON public.meta_pages;
CREATE POLICY meta_pages_manage ON public.meta_pages
  FOR ALL TO authenticated
  USING (
    private.has_permission('settings.integrations.manage')
    OR private.has_permission('marketing.integrations.manage')
    OR private.has_permission('settings:manage_roles')
  )
  WITH CHECK (
    private.has_permission('settings.integrations.manage')
    OR private.has_permission('marketing.integrations.manage')
    OR private.has_permission('settings:manage_roles')
  );

ALTER TABLE public.marketing_webhook_events
  ADD COLUMN IF NOT EXISTS page_id TEXT;

CREATE INDEX IF NOT EXISTS idx_marketing_webhook_events_page_id
  ON public.marketing_webhook_events (provider, page_id);

-- Seed initial requested Facebook Pages safely
INSERT INTO public.meta_pages (page_id, page_name, ad_account_ids, is_active, connection_status, webhook_subscription_status)
VALUES
  ('1531339583389970', 'IMMEK Softech Academy - Tambaram', '{}'::TEXT[], true, 'disconnected', 'unsubscribed'),
  ('1223354087537962', 'Immek Softech Academy', '{}'::TEXT[], true, 'disconnected', 'unsubscribed')
ON CONFLICT (page_id) DO NOTHING;
