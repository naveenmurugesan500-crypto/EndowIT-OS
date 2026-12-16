-- Migration 0018 (Asset & Equipment Management): Storage & Branch-Scoped RLS + Transactional RPCs (SECURITY INVOKER)

-- 1. Storage RLS for Private Bucket 'asset-documents' (<asset_id>/<uuid>-<filename>)
DROP POLICY IF EXISTS "asset_docs_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "asset_docs_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "asset_docs_storage_delete" ON storage.objects;

CREATE POLICY "asset_docs_storage_select" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'asset-documents'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.assets a
      WHERE a.id = ((storage.foldername(objects.name))[1])::uuid
        AND (private.has_permission('assets.register.view') OR private.has_permission('assets.maintenance.view') OR private.has_permission('inventory:read'))
        AND private.can_access_branch(a.branch_id)
    )
  );

CREATE POLICY "asset_docs_storage_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'asset-documents'
    AND (private.has_permission('assets.register.create') OR private.has_permission('assets.register.edit') OR private.has_permission('assets.maintenance.manage') OR private.has_permission('inventory:create'))
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.assets a
      WHERE a.id = ((storage.foldername(objects.name))[1])::uuid
        AND private.can_access_branch(a.branch_id)
    )
  );

CREATE POLICY "asset_docs_storage_delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'asset-documents'
    AND (private.has_permission('assets.register.edit') OR private.has_permission('assets.register.archive') OR private.has_permission('inventory:delete'))
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.assets a
      WHERE a.id = ((storage.foldername(objects.name))[1])::uuid
        AND private.can_access_branch(a.branch_id)
    )
  );

-- 2. Enable RLS & Branch-Isolated Policies on All Asset Tables
ALTER TABLE public.asset_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_transfer_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_maintenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "asset_categories_select" ON public.asset_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "asset_categories_manage" ON public.asset_categories FOR ALL TO authenticated
  USING (private.has_permission('assets.settings.manage') OR private.has_permission('inventory:update'))
  WITH CHECK (private.has_permission('assets.settings.manage') OR private.has_permission('inventory:update'));

-- Upgrade assets RLS to strict branch isolation & granular permissions
DROP POLICY IF EXISTS "assets_select" ON public.assets;
DROP POLICY IF EXISTS "assets_insert" ON public.assets;
DROP POLICY IF EXISTS "assets_update" ON public.assets;
DROP POLICY IF EXISTS "assets_delete" ON public.assets;

CREATE POLICY "assets_select" ON public.assets FOR SELECT TO authenticated
  USING (
    (
      (private.has_permission('assets.register.view') OR private.has_permission('assets.dashboard.view') OR private.has_permission('assets.warranty.view') OR private.has_permission('assets.reports.view') OR private.has_permission('inventory:read'))
      AND private.can_access_branch(branch_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = assets.current_assigned_employee_id AND e.profile_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "assets_insert" ON public.assets FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('assets.register.create') OR private.has_permission('inventory:create')) AND private.can_access_branch(branch_id));

CREATE POLICY "assets_update" ON public.assets FOR UPDATE TO authenticated
  USING ((private.has_permission('assets.register.edit') OR private.has_permission('assets.register.archive') OR private.has_permission('assets.assignments.manage') OR private.has_permission('assets.transfers.manage') OR private.has_permission('assets.maintenance.manage') OR private.has_permission('finance.journals.post') OR private.has_permission('inventory:update')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('assets.register.edit') OR private.has_permission('assets.register.archive') OR private.has_permission('assets.assignments.manage') OR private.has_permission('assets.transfers.manage') OR private.has_permission('assets.maintenance.manage') OR private.has_permission('finance.journals.post') OR private.has_permission('inventory:update')) AND private.can_access_branch(branch_id));

CREATE POLICY "assets_delete" ON public.assets FOR DELETE TO authenticated
  USING ((private.has_permission('assets.register.archive') OR private.has_permission('inventory:delete')) AND private.can_access_branch(branch_id));

CREATE POLICY "asset_assignments_select" ON public.asset_assignments FOR SELECT TO authenticated
  USING (
    ((private.has_permission('assets.assignments.view') OR private.has_permission('assets.dashboard.view') OR private.has_permission('inventory:read')) AND private.can_access_branch(branch_id))
    AND (
      private.has_permission('assets.register.view')
      OR private.has_permission('assets.assignments.manage')
      OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = asset_assignments.employee_id AND e.profile_id = (SELECT auth.uid()))
    )
  );

CREATE POLICY "asset_assignments_manage" ON public.asset_assignments FOR ALL TO authenticated
  USING ((private.has_permission('assets.assignments.manage') OR private.has_permission('assets.transfers.manage') OR private.has_permission('inventory:update')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('assets.assignments.manage') OR private.has_permission('assets.transfers.manage') OR private.has_permission('inventory:update')) AND private.can_access_branch(branch_id));

CREATE POLICY "asset_assignments_acknowledge_self" ON public.asset_assignments FOR UPDATE TO authenticated
  USING (status = 'active' AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = asset_assignments.employee_id AND e.profile_id = (SELECT auth.uid())))
  WITH CHECK (status = 'active' AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = asset_assignments.employee_id AND e.profile_id = (SELECT auth.uid())));

CREATE POLICY "asset_transfers_select" ON public.asset_transfer_history FOR SELECT TO authenticated
  USING (
    (private.has_permission('assets.transfers.view') OR private.has_permission('inventory:read'))
    AND (
      (from_branch_id IS NOT NULL AND private.can_access_branch(from_branch_id))
      OR (to_branch_id IS NOT NULL AND private.can_access_branch(to_branch_id))
    )
  );

CREATE POLICY "asset_transfers_manage" ON public.asset_transfer_history FOR ALL TO authenticated
  USING (
    (private.has_permission('assets.transfers.manage') OR private.has_permission('inventory:update'))
    AND (
      (from_branch_id IS NOT NULL AND private.can_access_branch(from_branch_id))
      OR (to_branch_id IS NOT NULL AND private.can_access_branch(to_branch_id))
    )
  )
  WITH CHECK (
    (private.has_permission('assets.transfers.manage') OR private.has_permission('inventory:update'))
    AND (from_branch_id IS NULL OR private.can_access_branch(from_branch_id))
  );

CREATE POLICY "asset_maintenance_select" ON public.asset_maintenance FOR SELECT TO authenticated
  USING ((private.has_permission('assets.maintenance.view') OR private.has_permission('assets.dashboard.view') OR private.has_permission('assets.reports.view') OR private.has_permission('inventory:read')) AND private.can_access_branch(branch_id));

CREATE POLICY "asset_maintenance_manage" ON public.asset_maintenance FOR ALL TO authenticated
  USING ((private.has_permission('assets.maintenance.manage') OR private.has_permission('finance.journals.post') OR private.has_permission('inventory:update')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('assets.maintenance.manage') OR private.has_permission('finance.journals.post') OR private.has_permission('inventory:update')) AND private.can_access_branch(branch_id));

CREATE POLICY "asset_documents_select" ON public.asset_documents FOR SELECT TO authenticated
  USING ((private.has_permission('assets.register.view') OR private.has_permission('assets.maintenance.view') OR private.has_permission('inventory:read')) AND private.can_access_branch(branch_id));

CREATE POLICY "asset_documents_manage" ON public.asset_documents FOR ALL TO authenticated
  USING ((private.has_permission('assets.register.create') OR private.has_permission('assets.register.edit') OR private.has_permission('assets.maintenance.manage') OR private.has_permission('inventory:create')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('assets.register.create') OR private.has_permission('assets.register.edit') OR private.has_permission('assets.maintenance.manage') OR private.has_permission('inventory:create')) AND private.can_access_branch(branch_id));

CREATE POLICY "asset_activity_logs_select" ON public.asset_activity_logs FOR SELECT TO authenticated
  USING ((private.has_permission('assets.register.view') OR private.has_permission('assets.dashboard.view') OR private.has_permission('inventory:read')) AND private.can_access_branch(branch_id));

CREATE POLICY "asset_activity_logs_insert" ON public.asset_activity_logs FOR INSERT TO authenticated
  WITH CHECK (private.can_access_branch(branch_id));

-- 3. Transactional RPCs (SECURITY INVOKER, Branch-Isolated & Concurrency-Safe)

-- 3a. Assign Asset to Employee (Prevents Duplicate Assignments & Blocks Maintenance/Retired Assets)
CREATE OR REPLACE FUNCTION public.assign_asset_tx(
  p_asset_id UUID,
  p_employee_id UUID,
  p_assigned_date DATE DEFAULT NULL,
  p_expected_return_date DATE DEFAULT NULL,
  p_issued_condition TEXT DEFAULT 'good',
  p_accessories TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.asset_assignments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_asset RECORD;
  v_emp RECORD;
  v_adate DATE := COALESCE(p_assigned_date, (timezone('Asia/Kolkata', now()))::date);
  v_assignment public.asset_assignments;
BEGIN
  IF NOT (private.has_permission('assets.assignments.manage') OR private.has_permission('inventory:update')) THEN
    RAISE EXCEPTION 'Missing permission to assign assets';
  END IF;

  SELECT * INTO v_asset FROM public.assets WHERE id = p_asset_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_asset.branch_id) THEN
    RAISE EXCEPTION 'Asset not found or branch access denied';
  END IF;

  IF v_asset.is_archived OR v_asset.status IN ('retired', 'disposed') THEN
    RAISE EXCEPTION 'Retired or archived assets cannot be assigned';
  END IF;

  IF v_asset.status = 'maintenance' THEN
    RAISE EXCEPTION 'Asset (%) is currently under maintenance and cannot be assigned', v_asset.asset_code;
  END IF;

  IF v_asset.status IN ('assigned', 'allocated') OR EXISTS (
    SELECT 1 FROM public.asset_assignments WHERE asset_id = p_asset_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Asset (%) already has an active employee assignment; return or transfer it first', v_asset.asset_code;
  END IF;

  SELECT id, branch_id, COALESCE(full_name, employee_code) AS emp_name, status
  INTO v_emp FROM public.employees WHERE id = p_employee_id;

  IF NOT FOUND OR NOT private.can_access_branch(v_emp.branch_id) THEN
    RAISE EXCEPTION 'Employee not found or branch access denied';
  END IF;

  IF v_emp.status IN ('resigned', 'terminated') THEN
    RAISE EXCEPTION 'Cannot assign assets to a separated employee';
  END IF;

  INSERT INTO public.asset_assignments (
    asset_id, employee_id, branch_id, assigned_date, expected_return_date,
    issued_condition, accessories_issued, status, assigned_by, notes
  ) VALUES (
    p_asset_id, p_employee_id, v_asset.branch_id, v_adate, p_expected_return_date,
    COALESCE(p_issued_condition, v_asset.condition), p_accessories, 'active', (SELECT auth.uid()), p_notes
  )
  RETURNING * INTO v_assignment;

  UPDATE public.assets
  SET status = 'assigned',
      current_assigned_employee_id = p_employee_id
  WHERE id = p_asset_id;

  INSERT INTO public.asset_activity_logs (asset_id, branch_id, actor_id, activity_type, summary, metadata)
  VALUES (
    p_asset_id, v_asset.branch_id, (SELECT auth.uid()), 'assigned',
    'Assigned to ' || v_emp.emp_name || ' (' || COALESCE(p_issued_condition, v_asset.condition) || ')',
    jsonb_build_object('assignment_id', v_assignment.id, 'employee_id', p_employee_id, 'assigned_date', v_adate)
  );

  RETURN v_assignment;
END;
$$;

-- 3b. Return Assigned Asset
CREATE OR REPLACE FUNCTION public.return_asset_tx(
  p_assignment_id UUID,
  p_returned_date DATE DEFAULT NULL,
  p_returned_condition TEXT DEFAULT 'good',
  p_return_remarks TEXT DEFAULT NULL
)
RETURNS public.asset_assignments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_assign RECORD;
  v_asset RECORD;
  v_rdate DATE := COALESCE(p_returned_date, (timezone('Asia/Kolkata', now()))::date);
  v_next_status TEXT;
  v_updated public.asset_assignments;
BEGIN
  IF NOT (private.has_permission('assets.assignments.manage') OR private.has_permission('inventory:update')) THEN
    RAISE EXCEPTION 'Missing permission to process asset returns';
  END IF;

  SELECT * INTO v_assign FROM public.asset_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_assign.branch_id) THEN
    RAISE EXCEPTION 'Assignment record not found or branch access denied';
  END IF;

  IF v_assign.status <> 'active' THEN
    RAISE EXCEPTION 'Only active assignments can be returned (current status: %)', v_assign.status;
  END IF;

  IF v_rdate < v_assign.assigned_date THEN
    RAISE EXCEPTION 'Return date (%) cannot precede assignment date (%)', v_rdate, v_assign.assigned_date;
  END IF;

  SELECT * INTO v_asset FROM public.assets WHERE id = v_assign.asset_id FOR UPDATE;

  UPDATE public.asset_assignments
  SET status = 'returned',
      returned_date = v_rdate,
      returned_condition = p_returned_condition,
      return_remarks = p_return_remarks,
      returned_by = (SELECT auth.uid())
  WHERE id = p_assignment_id
  RETURNING * INTO v_updated;

  v_next_status := CASE
    WHEN p_returned_condition = 'retired' THEN 'retired'
    WHEN p_returned_condition = 'needs_repair' THEN 'maintenance'
    ELSE 'available'
  END;

  UPDATE public.assets
  SET status = v_next_status,
      condition = p_returned_condition,
      current_assigned_employee_id = NULL
  WHERE id = v_assign.asset_id;

  INSERT INTO public.asset_activity_logs (asset_id, branch_id, actor_id, activity_type, summary, metadata)
  VALUES (
    v_assign.asset_id, v_assign.branch_id, (SELECT auth.uid()), 'returned',
    'Returned from employee with condition: ' || p_returned_condition,
    jsonb_build_object('assignment_id', p_assignment_id, 'returned_date', v_rdate, 'next_status', v_next_status)
  );

  RETURN v_updated;
END;
$$;

-- 3c. Confirm Asset Transfer (Employee-to-Employee, Department, Branch, Location)
CREATE OR REPLACE FUNCTION public.confirm_asset_transfer_tx(
  p_transfer_id UUID
)
RETURNS public.asset_transfer_history
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_tr RECORD;
  v_asset RECORD;
  v_target_emp RECORD;
  v_new_branch UUID;
  v_new_dept UUID;
  v_new_loc TEXT;
  v_new_emp UUID;
  v_updated public.asset_transfer_history;
BEGIN
  IF NOT (private.has_permission('assets.transfers.manage') OR private.has_permission('inventory:update')) THEN
    RAISE EXCEPTION 'Missing permission to confirm asset transfers';
  END IF;

  SELECT * INTO v_tr FROM public.asset_transfer_history WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transfer request not found';
  END IF;

  IF v_tr.status <> 'pending' THEN
    RAISE EXCEPTION 'Transfer is already %', v_tr.status;
  END IF;

  SELECT * INTO v_asset FROM public.assets WHERE id = v_tr.asset_id FOR UPDATE;
  IF NOT FOUND OR NOT (
    private.can_access_branch(v_asset.branch_id)
    OR (v_tr.to_branch_id IS NOT NULL AND private.can_access_branch(v_tr.to_branch_id))
  ) THEN
    RAISE EXCEPTION 'Asset not found or branch access denied';
  END IF;

  IF v_asset.is_archived OR v_asset.status IN ('retired', 'disposed') THEN
    RAISE EXCEPTION 'Retired or archived assets cannot be transferred';
  END IF;

  v_new_branch := COALESCE(v_tr.to_branch_id, v_asset.branch_id);
  v_new_dept := COALESCE(v_tr.to_department_id, v_asset.department_id);
  v_new_loc := COALESCE(NULLIF(trim(v_tr.to_location), ''), v_asset.location);
  v_new_emp := v_asset.current_assigned_employee_id;

  IF v_tr.transfer_type = 'employee_to_employee' THEN
    IF v_tr.to_employee_id IS NULL THEN
      RAISE EXCEPTION 'Destination employee is required for employee-to-employee transfer';
    END IF;
    SELECT id, branch_id INTO v_target_emp FROM public.employees WHERE id = v_tr.to_employee_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Destination employee not found';
    END IF;

    UPDATE public.asset_assignments
    SET status = 'transferred',
        returned_date = GREATEST(assigned_date, v_tr.transfer_date),
        return_remarks = COALESCE(v_tr.remarks, 'Transferred to another staff member'),
        returned_by = (SELECT auth.uid())
    WHERE asset_id = v_asset.id AND status = 'active';

    INSERT INTO public.asset_assignments (
      asset_id, employee_id, branch_id, assigned_date, issued_condition, status, assigned_by, notes
    ) VALUES (
      v_asset.id, v_tr.to_employee_id, v_new_branch, v_tr.transfer_date,
      CASE WHEN v_asset.condition IN ('new','good','fair','needs_repair') THEN v_asset.condition ELSE 'good' END,
      'active', (SELECT auth.uid()), COALESCE(v_tr.remarks, 'Received via transfer')
    );

    v_new_emp := v_tr.to_employee_id;
    UPDATE public.assets SET status = 'assigned' WHERE id = v_asset.id AND status = 'available';
  END IF;

  UPDATE public.assets
  SET branch_id = v_new_branch,
      department_id = v_new_dept,
      location = v_new_loc,
      current_assigned_employee_id = v_new_emp
  WHERE id = v_asset.id;

  UPDATE public.asset_transfer_history
  SET status = 'confirmed',
      confirmed_by = (SELECT auth.uid()),
      confirmed_at = timezone('utc', now())
  WHERE id = p_transfer_id
  RETURNING * INTO v_updated;

  INSERT INTO public.asset_activity_logs (asset_id, branch_id, actor_id, activity_type, summary, metadata)
  VALUES (
    v_asset.id, v_new_branch, (SELECT auth.uid()), 'transferred',
    'Confirmed ' || replace(v_tr.transfer_type, '_', ' ') || ' transfer',
    jsonb_build_object('transfer_id', p_transfer_id, 'transfer_type', v_tr.transfer_type)
  );

  RETURN v_updated;
END;
$$;

-- 3d. Maintenance Lifecycle Transition (Schedule / Start / Complete / Cancel)
CREATE OR REPLACE FUNCTION public.manage_asset_maintenance_tx(
  p_maintenance_id UUID,
  p_next_status TEXT,
  p_service_date DATE DEFAULT NULL,
  p_next_service_date DATE DEFAULT NULL,
  p_repair_cost_inr NUMERIC DEFAULT NULL,
  p_completion_notes TEXT DEFAULT NULL
)
RETURNS public.asset_maintenance
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_m RECORD;
  v_asset RECORD;
  v_sdate DATE;
  v_other_active BOOLEAN;
  v_updated public.asset_maintenance;
BEGIN
  IF NOT (private.has_permission('assets.maintenance.manage') OR private.has_permission('inventory:update')) THEN
    RAISE EXCEPTION 'Missing permission to manage asset maintenance';
  END IF;

  IF p_next_status NOT IN ('in_progress', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid maintenance transition target: %', p_next_status;
  END IF;

  SELECT * INTO v_m FROM public.asset_maintenance WHERE id = p_maintenance_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_m.branch_id) THEN
    RAISE EXCEPTION 'Maintenance record not found or branch access denied';
  END IF;

  IF v_m.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'Maintenance ticket is already % and cannot transition', v_m.status;
  END IF;

  SELECT * INTO v_asset FROM public.assets WHERE id = v_m.asset_id FOR UPDATE;
  v_sdate := COALESCE(p_service_date, v_m.service_date, (timezone('Asia/Kolkata', now()))::date);

  IF p_next_status = 'in_progress' THEN
    IF v_asset.status IN ('assigned', 'allocated') THEN
      RAISE EXCEPTION 'Return active employee assignment before starting workshop maintenance';
    END IF;
    UPDATE public.assets SET status = 'maintenance' WHERE id = v_m.asset_id;
  ELSIF p_next_status = 'completed' THEN
    UPDATE public.assets
    SET status = CASE WHEN is_archived OR status IN ('retired', 'disposed') THEN status
                      WHEN current_assigned_employee_id IS NOT NULL THEN 'assigned'
                      ELSE 'available' END,
        condition = CASE WHEN condition = 'needs_repair' THEN 'good' ELSE condition END
    WHERE id = v_m.asset_id;
  ELSIF p_next_status = 'cancelled' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.asset_maintenance
      WHERE asset_id = v_m.asset_id AND id <> v_m.id AND status = 'in_progress'
    ) INTO v_other_active;

    IF NOT v_other_active AND v_asset.status = 'maintenance' THEN
      UPDATE public.assets
      SET status = CASE WHEN current_assigned_employee_id IS NOT NULL THEN 'assigned' ELSE 'available' END
      WHERE id = v_m.asset_id;
    END IF;
  END IF;

  UPDATE public.asset_maintenance
  SET status = p_next_status,
      service_date = CASE WHEN p_next_status IN ('in_progress', 'completed') THEN v_sdate ELSE service_date END,
      next_service_date = COALESCE(p_next_service_date, next_service_date),
      repair_cost_inr = COALESCE(p_repair_cost_inr, repair_cost_inr),
      completion_notes = COALESCE(p_completion_notes, completion_notes),
      completed_by = CASE WHEN p_next_status = 'completed' THEN (SELECT auth.uid()) ELSE completed_by END,
      completed_at = CASE WHEN p_next_status = 'completed' THEN timezone('utc', now()) ELSE completed_at END
  WHERE id = p_maintenance_id
  RETURNING * INTO v_updated;

  INSERT INTO public.asset_activity_logs (asset_id, branch_id, actor_id, activity_type, summary, metadata)
  VALUES (
    v_m.asset_id, v_m.branch_id, (SELECT auth.uid()), 'maintenance_' || p_next_status,
    'Maintenance (' || v_m.service_provider || ') marked ' || replace(p_next_status, '_', ' '),
    jsonb_build_object('maintenance_id', p_maintenance_id, 'repair_cost_inr', v_updated.repair_cost_inr)
  );

  RETURN v_updated;
END;
$$;

-- 3e. Optional Authorized Finance GL Posting for Asset Purchase or Maintenance Expense
CREATE OR REPLACE FUNCTION public.post_asset_finance_entry_tx(
  p_kind TEXT,
  p_record_id UUID,
  p_bank_account_id UUID,
  p_posting_date DATE DEFAULT NULL
)
RETURNS public.journal_entries
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_bank RECORD;
  v_asset RECORD;
  v_maint RECORD;
  v_pdate DATE := COALESCE(p_posting_date, (timezone('Asia/Kolkata', now()))::date);
  v_je public.journal_entries;
BEGIN
  IF NOT (private.has_permission('finance.journals.post') OR private.has_permission('finance.expenses.approve')) THEN
    RAISE EXCEPTION 'Missing Finance authorization to post asset accounting entries';
  END IF;

  SELECT id, branch_id, gl_account_id, name, is_active INTO v_bank
  FROM public.bank_cash_accounts WHERE id = p_bank_account_id FOR UPDATE;
  IF NOT FOUND OR NOT v_bank.is_active OR NOT private.can_access_branch(v_bank.branch_id) THEN
    RAISE EXCEPTION 'Selected bank/cash account not found or branch access denied';
  END IF;

  IF p_kind = 'purchase' THEN
    SELECT * INTO v_asset FROM public.assets WHERE id = p_record_id FOR UPDATE;
    IF NOT FOUND OR NOT private.can_access_branch(v_asset.branch_id) THEN
      RAISE EXCEPTION 'Asset not found or branch access denied';
    END IF;
    IF v_asset.finance_already_recorded OR v_asset.purchase_journal_entry_id IS NOT NULL THEN
      RAISE EXCEPTION 'Purchase accounting entry is already recorded for asset %', COALESCE(v_asset.asset_code, v_asset.asset_tag);
    END IF;
    IF COALESCE(v_asset.purchase_cost_inr, 0) <= 0 THEN
      RAISE EXCEPTION 'Asset purchase cost must exceed zero to post a Finance journal';
    END IF;

    INSERT INTO public.journal_entries (branch_id, entry_date, description, source_type, source_id, reference_no, status, posted_by, created_by)
    VALUES (
      v_asset.branch_id, v_pdate,
      'Asset Purchase ' || COALESCE(v_asset.asset_code, v_asset.asset_tag) || ' — ' || COALESCE(v_asset.asset_name, v_asset.name),
      'asset_purchase', v_asset.id, COALESCE(v_asset.asset_code, v_asset.asset_tag), 'posted', (SELECT auth.uid()), (SELECT auth.uid())
    )
    RETURNING * INTO v_je;

    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description) VALUES
      (v_je.id, 1, private.coa_id('1500'), v_asset.branch_id, v_asset.purchase_cost_inr, 0, COALESCE(v_asset.asset_name, v_asset.name)),
      (v_je.id, 2, v_bank.gl_account_id, v_asset.branch_id, 0, v_asset.purchase_cost_inr, 'Paid from ' || v_bank.name);

    UPDATE public.bank_cash_accounts SET current_balance_inr = current_balance_inr - v_asset.purchase_cost_inr WHERE id = p_bank_account_id;

    INSERT INTO public.bank_transactions (branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no, source_type, source_id, journal_entry_id, created_by)
    VALUES (
      v_asset.branch_id, p_bank_account_id, v_pdate, 'asset_purchase', 'outflow', v_asset.purchase_cost_inr,
      'Asset Purchase ' || COALESCE(v_asset.asset_code, v_asset.asset_tag),
      COALESCE(v_asset.asset_code, v_asset.asset_tag), 'asset_purchase', v_asset.id, v_je.id, (SELECT auth.uid())
    );

    UPDATE public.assets SET purchase_journal_entry_id = v_je.id WHERE id = v_asset.id;

    INSERT INTO public.asset_activity_logs (asset_id, branch_id, actor_id, activity_type, summary, metadata)
    VALUES (
      v_asset.id, v_asset.branch_id, (SELECT auth.uid()), 'finance_posted',
      'Posted asset purchase entry ' || v_je.entry_number || ' to Finance GL',
      jsonb_build_object('journal_entry_id', v_je.id, 'amount_inr', v_asset.purchase_cost_inr)
    );

    RETURN v_je;
  ELSIF p_kind = 'maintenance' THEN
    SELECT * INTO v_maint FROM public.asset_maintenance WHERE id = p_record_id FOR UPDATE;
    IF NOT FOUND OR NOT private.can_access_branch(v_maint.branch_id) THEN
      RAISE EXCEPTION 'Maintenance record not found or branch access denied';
    END IF;
    IF v_maint.finance_already_recorded OR v_maint.journal_entry_id IS NOT NULL THEN
      RAISE EXCEPTION 'Maintenance accounting entry is already recorded for this repair';
    END IF;
    IF COALESCE(v_maint.repair_cost_inr, 0) <= 0 THEN
      RAISE EXCEPTION 'Repair cost must exceed zero to post a Finance journal';
    END IF;

    SELECT * INTO v_asset FROM public.assets WHERE id = v_maint.asset_id;

    INSERT INTO public.journal_entries (branch_id, entry_date, description, source_type, source_id, reference_no, status, posted_by, created_by)
    VALUES (
      v_maint.branch_id, v_pdate,
      'Asset Repair ' || COALESCE(v_asset.asset_code, v_asset.asset_tag) || ' — ' || v_maint.service_provider,
      'asset_maintenance', v_maint.id, COALESCE(v_asset.asset_code, v_asset.asset_tag), 'posted', (SELECT auth.uid()), (SELECT auth.uid())
    )
    RETURNING * INTO v_je;

    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description) VALUES
      (v_je.id, 1, private.coa_id('5610'), v_maint.branch_id, v_maint.repair_cost_inr, 0, v_maint.problem_description),
      (v_je.id, 2, v_bank.gl_account_id, v_maint.branch_id, 0, v_maint.repair_cost_inr, 'Paid from ' || v_bank.name);

    UPDATE public.bank_cash_accounts SET current_balance_inr = current_balance_inr - v_maint.repair_cost_inr WHERE id = p_bank_account_id;

    INSERT INTO public.bank_transactions (branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no, source_type, source_id, journal_entry_id, created_by)
    VALUES (
      v_maint.branch_id, p_bank_account_id, v_pdate, 'asset_maintenance', 'outflow', v_maint.repair_cost_inr,
      'Asset Maintenance ' || COALESCE(v_asset.asset_code, v_asset.asset_tag),
      COALESCE(v_asset.asset_code, v_asset.asset_tag), 'asset_maintenance', v_maint.id, v_je.id, (SELECT auth.uid())
    );

    UPDATE public.asset_maintenance SET journal_entry_id = v_je.id WHERE id = v_maint.id;

    INSERT INTO public.asset_activity_logs (asset_id, branch_id, actor_id, activity_type, summary, metadata)
    VALUES (
      v_maint.asset_id, v_maint.branch_id, (SELECT auth.uid()), 'finance_posted',
      'Posted maintenance expense ' || v_je.entry_number || ' to Finance GL',
      jsonb_build_object('journal_entry_id', v_je.id, 'maintenance_id', v_maint.id, 'amount_inr', v_maint.repair_cost_inr)
    );

    RETURN v_je;
  ELSE
    RAISE EXCEPTION 'Invalid asset finance posting kind: %', p_kind;
  END IF;
END;
$$;
