-- EndowIT OS: Phase 1 Hugging Face AI Assistant (English & Tamil)
-- Forward-only migration: adds ai_interaction_logs, AI permissions, and RLS policies

CREATE TABLE IF NOT EXISTS public.ai_interaction_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL DEFAULT 'lead',
  entity_id UUID,
  task_type TEXT NOT NULL CHECK (task_type IN ('summarize_lead', 'draft_reply', 'translate')),
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'ta')),
  provider TEXT NOT NULL DEFAULT 'huggingface',
  model_name TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed')),
  latency_ms INTEGER,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_interaction_logs_entity
  ON public.ai_interaction_logs (entity_type, entity_id, created_at DESC);

ALTER TABLE public.ai_interaction_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_interaction_logs_select ON public.ai_interaction_logs;
CREATE POLICY ai_interaction_logs_select ON public.ai_interaction_logs
  FOR SELECT TO authenticated
  USING (
    private.has_permission('ai.assistant.use')
    OR private.has_permission('ai.settings.manage')
    OR private.has_permission('settings:manage_roles')
  );

DROP POLICY IF EXISTS ai_interaction_logs_insert ON public.ai_interaction_logs;
CREATE POLICY ai_interaction_logs_insert ON public.ai_interaction_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('ai.assistant.use')
    OR private.has_permission('ai.settings.manage')
    OR private.has_permission('settings:manage_roles')
  );

INSERT INTO public.permissions (code, module, action, description)
VALUES
  ('ai.assistant.use', 'ai', 'use', 'Use EndowIT AI Lead Assistant (English & Tamil)'),
  ('ai.settings.manage', 'ai', 'manage', 'Configure AI service & Hugging Face provider settings')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN ('ai.assistant.use', 'ai.settings.manage')
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code = 'ai.assistant.use'
WHERE r.slug IN ('team_manager', 'counselor')
ON CONFLICT DO NOTHING;
