-- Forward-only migration: UI Appearance & Customization Preferences (Org Defaults + Per-User Overrides)

ALTER TABLE public.organization_settings
  ADD COLUMN IF NOT EXISTS ui_defaults JSONB NOT NULL DEFAULT '{
    "theme": "light",
    "accentColor": "royal_blue",
    "fontFamily": "plus_jakarta",
    "fontSize": "md",
    "layoutDensity": "comfortable",
    "tableDensity": "default",
    "sidebarCollapsed": false,
    "sidebarWidth": "default",
    "defaultDashboard": "/dashboard",
    "dateFormat": "dd_mmm_yyyy",
    "currencyDecimals": "always_2",
    "compactCurrency": false,
    "dashboardWidgets": [
      {"id": "kpi_grid", "visible": true, "order": 0},
      {"id": "quick_links", "visible": true, "order": 1},
      {"id": "role_scope", "visible": true, "order": 2},
      {"id": "recent_audits", "visible": true, "order": 3}
    ]
  }'::jsonb;

CREATE TABLE IF NOT EXISTS public.user_ui_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_user_ui_preferences_updated ON public.user_ui_preferences;
CREATE TRIGGER trg_user_ui_preferences_updated
  BEFORE UPDATE ON public.user_ui_preferences
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_ui_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_ui_preferences_self_select ON public.user_ui_preferences;
CREATE POLICY user_ui_preferences_self_select ON public.user_ui_preferences
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND private.is_active_user());

DROP POLICY IF EXISTS user_ui_preferences_self_insert ON public.user_ui_preferences;
CREATE POLICY user_ui_preferences_self_insert ON public.user_ui_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND private.is_active_user());

DROP POLICY IF EXISTS user_ui_preferences_self_update ON public.user_ui_preferences;
CREATE POLICY user_ui_preferences_self_update ON public.user_ui_preferences
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND private.is_active_user())
  WITH CHECK (user_id = (SELECT auth.uid()) AND private.is_active_user());

DROP POLICY IF EXISTS user_ui_preferences_self_delete ON public.user_ui_preferences;
CREATE POLICY user_ui_preferences_self_delete ON public.user_ui_preferences
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) AND private.is_active_user());

INSERT INTO public.permissions (code, module, action, description) VALUES
  ('settings.appearance.manage', 'settings', 'appearance.manage', 'Configure organization-wide default theme, typography, density, and dashboard preferences')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code = 'settings.appearance.manage'
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;
