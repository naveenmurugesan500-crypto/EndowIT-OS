-- Migration 0001: Core RBAC, Profiles, Audit Logs, and Security Helpers
-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Non-exposed schema for internal security helpers
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- 1. Roles
CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Permissions
CREATE TABLE public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_permissions_module ON public.permissions(module);

-- 3. Role Permissions
CREATE TABLE public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX idx_role_permissions_permission_id ON public.role_permissions(permission_id);

-- 4. Profiles (1:1 with auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  avatar_url TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_profiles_role_id ON public.profiles(role_id);
CREATE INDEX idx_profiles_is_active ON public.profiles(is_active);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Audit Logs (immutable append-only trail)
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  old_data JSONB,
  new_data JSONB,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_audit_logs_actor_id ON public.audit_logs(actor_id);
CREATE INDEX idx_audit_logs_module_created ON public.audit_logs(module, created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- 6. Private RBAC helper functions (never in public schema)
CREATE OR REPLACE FUNCTION private.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.has_permission(perm_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.roles r ON r.id = p.role_id
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE p.id = (SELECT auth.uid())
      AND p.is_active = true
      AND (r.slug = 'super_admin' OR perm.code = perm_code)
  );
$$;

CREATE OR REPLACE FUNCTION private.current_role_slug()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.slug
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = (SELECT auth.uid())
    AND p.is_active = true
  LIMIT 1;
$$;

-- Enable RLS on all tables
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- RLS: roles
CREATE POLICY "roles_select_active"
  ON public.roles FOR SELECT TO authenticated
  USING (private.is_active_user());

CREATE POLICY "roles_insert_admin"
  ON public.roles FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('settings:manage_roles'));

CREATE POLICY "roles_update_admin"
  ON public.roles FOR UPDATE TO authenticated
  USING (private.has_permission('settings:manage_roles'))
  WITH CHECK (private.has_permission('settings:manage_roles'));

CREATE POLICY "roles_delete_admin"
  ON public.roles FOR DELETE TO authenticated
  USING (private.has_permission('settings:manage_roles') AND is_system = false);

-- RLS: permissions
CREATE POLICY "permissions_select_active"
  ON public.permissions FOR SELECT TO authenticated
  USING (private.is_active_user());

-- RLS: role_permissions
CREATE POLICY "role_permissions_select_active"
  ON public.role_permissions FOR SELECT TO authenticated
  USING (private.is_active_user());

CREATE POLICY "role_permissions_insert_admin"
  ON public.role_permissions FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('settings:manage_roles'));

CREATE POLICY "role_permissions_delete_admin"
  ON public.role_permissions FOR DELETE TO authenticated
  USING (private.has_permission('settings:manage_roles'));

-- RLS: profiles
CREATE POLICY "profiles_select_authorized"
  ON public.profiles FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR private.has_permission('users:read')
    OR private.is_active_user()
  );

CREATE POLICY "profiles_insert_admin"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('users:create'));

CREATE POLICY "profiles_update_authorized"
  ON public.profiles FOR UPDATE TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR private.has_permission('users:update')
  )
  WITH CHECK (
    (id = (SELECT auth.uid()) AND role_id = (SELECT p.role_id FROM public.profiles p WHERE p.id = (SELECT auth.uid())))
    OR private.has_permission('users:update')
  );

-- RLS: audit_logs (read by authorized admins, insert by active authenticated users for their own actor_id)
CREATE POLICY "audit_logs_select_authorized"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (private.has_permission('audit:read'));

CREATE POLICY "audit_logs_insert_self"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (
    private.is_active_user()
    AND (actor_id IS NULL OR actor_id = (SELECT auth.uid()))
  );
