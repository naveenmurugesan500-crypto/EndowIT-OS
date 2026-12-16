-- Migration 0010: Move profiles_guard_branch_privilege() from exposed public schema to private schema
CREATE OR REPLACE FUNCTION private.profiles_guard_branch_privilege()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_role_slug TEXT;
  v_actor_role_slug TEXT;
BEGIN
  SELECT r.slug INTO v_target_role_slug
  FROM public.roles r
  WHERE r.id = NEW.role_id;

  IF v_target_role_slug NOT IN ('super_admin', 'admin') THEN
    NEW.can_access_all_branches := false;
  END IF;

  IF (SELECT auth.uid()) IS NOT NULL THEN
    v_actor_role_slug := private.current_role_slug();
    IF NEW.can_access_all_branches = true
       AND (TG_OP = 'INSERT' OR COALESCE(OLD.can_access_all_branches, false) = false)
       AND v_actor_role_slug <> 'super_admin' THEN
      RAISE EXCEPTION 'Only super_admin can grant multi-branch access';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.profiles_guard_branch_privilege() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_profiles_guard_branch_privilege ON public.profiles;
CREATE TRIGGER trg_profiles_guard_branch_privilege
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.profiles_guard_branch_privilege();

DROP FUNCTION IF EXISTS public.profiles_guard_branch_privilege();
