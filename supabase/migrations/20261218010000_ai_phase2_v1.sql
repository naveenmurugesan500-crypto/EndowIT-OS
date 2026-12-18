-- EndowIT OS: Phase 2 Hugging Face AI Settings & n8n Integration
-- Forward-only migration: adds ai_settings JSONB column to organization_settings

ALTER TABLE public.organization_settings
  ADD COLUMN IF NOT EXISTS ai_settings JSONB NOT NULL DEFAULT '{
    "provider": "huggingface",
    "default_model": "Qwen/Qwen2.5-7B-Instruct",
    "enabled_languages": ["en", "ta"],
    "auto_summarize_on_n8n": false
  }'::jsonb;
