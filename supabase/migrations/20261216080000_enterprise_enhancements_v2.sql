-- Milestone 9 / Enterprise Enhancements:
-- 1. Employee encrypted sensitive PII table (Aadhaar & Bank Account) + personal_email
-- 2. Organization settings, configurable server-side Email Provider & Document Email Logs
-- 3. Multi-line billable Academy Service Invoices + idempotency + create_service_invoice_tx RPC
-- 4. Atomic anti-escalation RBAC update_role_permissions_tx RPC & granular Settings permissions

-- Apply safely in Supabase transaction

-- 1. Extend employees with personal_email and isolate encrypted Aadhaar & Bank Account numbers
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS personal_email TEXT;

CREATE TABLE IF NOT EXISTS public.employee_sensitive_pii (
  employee_id UUID PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id),
  aadhaar_encrypted TEXT,
  bank_account_encrypted TEXT,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_sensitive_pii_branch
  ON public.employee_sensitive_pii(branch_id);

DROP TRIGGER IF EXISTS trg_employee_sensitive_pii_updated ON public.employee_sensitive_pii;
CREATE TRIGGER trg_employee_sensitive_pii_updated
  BEFORE UPDATE ON public.employee_sensitive_pii
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.employee_sensitive_pii ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS employee_sensitive_pii_select ON public.employee_sensitive_pii;
CREATE POLICY employee_sensitive_pii_select ON public.employee_sensitive_pii
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = employee_sensitive_pii.employee_id
        AND (
          e.profile_id = (SELECT auth.uid())
          OR (
            private.has_permission('hr.employees.sensitive')
            AND private.can_access_branch(e.branch_id)
          )
        )
    )
  );

DROP POLICY IF EXISTS employee_sensitive_pii_insert ON public.employee_sensitive_pii;
CREATE POLICY employee_sensitive_pii_insert ON public.employee_sensitive_pii
  FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('hr.employees.manage') OR private.has_permission('hr:update'))
    AND private.can_access_branch(branch_id)
  );

DROP POLICY IF EXISTS employee_sensitive_pii_update ON public.employee_sensitive_pii;
CREATE POLICY employee_sensitive_pii_update ON public.employee_sensitive_pii
  FOR UPDATE TO authenticated
  USING (
    (private.has_permission('hr.employees.manage') OR private.has_permission('hr:update'))
    AND private.can_access_branch(branch_id)
  )
  WITH CHECK (
    (private.has_permission('hr.employees.manage') OR private.has_permission('hr:update'))
    AND private.can_access_branch(branch_id)
  );

-- 2. Organization / Company Settings (used for PDF Payslips & Invoices)
CREATE TABLE IF NOT EXISTS public.organization_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key TEXT NOT NULL UNIQUE DEFAULT 'default',
  company_legal_name TEXT NOT NULL DEFAULT 'EndowIT Academy Pvt. Ltd.',
  company_short_name TEXT NOT NULL DEFAULT 'EndowIT Academy',
  company_gstin TEXT,
  company_pan TEXT,
  company_address TEXT NOT NULL DEFAULT 'Bengaluru, Karnataka, India',
  company_phone TEXT,
  company_email TEXT NOT NULL DEFAULT 'accounts@endowit.in',
  company_website TEXT,
  default_invoice_terms TEXT NOT NULL DEFAULT 'Payment due within 7 days of issue. Cheques payable to EndowIT Academy Pvt. Ltd.',
  default_currency TEXT NOT NULL DEFAULT 'INR',
  primary_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_organization_settings_updated ON public.organization_settings;
CREATE TRIGGER trg_organization_settings_updated
  BEFORE UPDATE ON public.organization_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS organization_settings_select ON public.organization_settings;
CREATE POLICY organization_settings_select ON public.organization_settings
  FOR SELECT TO authenticated
  USING (private.is_active_user());

DROP POLICY IF EXISTS organization_settings_insert ON public.organization_settings;
CREATE POLICY organization_settings_insert ON public.organization_settings
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('settings.general.manage')
    OR private.has_permission('settings:manage_roles')
  );

DROP POLICY IF EXISTS organization_settings_update ON public.organization_settings;
CREATE POLICY organization_settings_update ON public.organization_settings
  FOR UPDATE TO authenticated
  USING (
    private.has_permission('settings.general.manage')
    OR private.has_permission('settings:manage_roles')
  )
  WITH CHECK (
    private.has_permission('settings.general.manage')
    OR private.has_permission('settings:manage_roles')
  );

INSERT INTO public.organization_settings (singleton_key)
VALUES ('default')
ON CONFLICT (singleton_key) DO NOTHING;

-- 3. Server-side Configurable Email Provider & Delivery Logs (Payslips + Invoices)
CREATE TABLE IF NOT EXISTS public.email_provider_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key TEXT NOT NULL UNIQUE DEFAULT 'default',
  provider TEXT NOT NULL CHECK (provider IN ('disconnected', 'resend', 'webhook_relay')) DEFAULT 'disconnected',
  is_active BOOLEAN NOT NULL DEFAULT false,
  from_name TEXT NOT NULL DEFAULT 'EndowIT Academy',
  from_email TEXT,
  reply_to_email TEXT,
  api_endpoint TEXT,
  secret_encrypted TEXT,
  secret_masked TEXT,
  last_tested_at TIMESTAMPTZ,
  last_test_status TEXT,
  last_error TEXT,
  updated_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_email_provider_settings_updated ON public.email_provider_settings;
CREATE TRIGGER trg_email_provider_settings_updated
  BEFORE UPDATE ON public.email_provider_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.email_provider_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_provider_settings_select ON public.email_provider_settings;
CREATE POLICY email_provider_settings_select ON public.email_provider_settings
  FOR SELECT TO authenticated
  USING (
    private.has_permission('settings.notifications.manage')
    OR private.has_permission('settings:manage_roles')
    OR private.has_permission('hr.payroll.approve')
    OR private.has_permission('hr.payroll.view')
    OR private.has_permission('finance.invoices.email')
    OR private.has_permission('finance.invoices.manage')
  );

DROP POLICY IF EXISTS email_provider_settings_insert ON public.email_provider_settings;
CREATE POLICY email_provider_settings_insert ON public.email_provider_settings
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('settings.notifications.manage')
    OR private.has_permission('settings:manage_roles')
  );

DROP POLICY IF EXISTS email_provider_settings_update ON public.email_provider_settings;
CREATE POLICY email_provider_settings_update ON public.email_provider_settings
  FOR UPDATE TO authenticated
  USING (
    private.has_permission('settings.notifications.manage')
    OR private.has_permission('settings:manage_roles')
  )
  WITH CHECK (
    private.has_permission('settings.notifications.manage')
    OR private.has_permission('settings:manage_roles')
  );

INSERT INTO public.email_provider_settings (singleton_key, provider, is_active)
VALUES ('default', 'disconnected', false)
ON CONFLICT (singleton_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.document_email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_type TEXT NOT NULL CHECK (document_type IN ('payslip', 'invoice')),
  document_id UUID NOT NULL,
  document_number TEXT,
  branch_id UUID REFERENCES public.branches(id),
  recipient_email TEXT,
  recipient_name TEXT,
  provider TEXT NOT NULL DEFAULT 'disconnected',
  status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'failed', 'skipped_no_email', 'disconnected')),
  idempotency_key TEXT UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 1,
  provider_message_id TEXT,
  error_message TEXT,
  last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  triggered_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_email_logs_doc
  ON public.document_email_logs(document_type, document_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_document_email_logs_status
  ON public.document_email_logs(status, last_attempt_at DESC);
CREATE INDEX IF NOT EXISTS idx_document_email_logs_branch
  ON public.document_email_logs(branch_id);

DROP TRIGGER IF EXISTS trg_document_email_logs_updated ON public.document_email_logs;
CREATE TRIGGER trg_document_email_logs_updated
  BEFORE UPDATE ON public.document_email_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.document_email_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS document_email_logs_select ON public.document_email_logs;
CREATE POLICY document_email_logs_select ON public.document_email_logs
  FOR SELECT TO authenticated
  USING (
    private.has_permission('settings.notifications.manage')
    OR (
      document_type = 'payslip'
      AND EXISTS (
        SELECT 1
        FROM public.payroll_runs pr
        JOIN public.employees e ON e.id = pr.employee_id
        WHERE pr.id = document_email_logs.document_id
          AND (
            e.profile_id = (SELECT auth.uid())
            OR (
              (private.has_permission('hr.payroll.view') OR private.has_permission('hr:payroll_read'))
              AND private.can_access_branch(pr.branch_id)
            )
          )
      )
    )
    OR (
      document_type = 'invoice'
      AND (private.has_permission('finance.invoices.view') OR private.has_permission('finance:read'))
      AND (branch_id IS NULL OR private.can_access_branch(branch_id))
    )
  );

DROP POLICY IF EXISTS document_email_logs_insert ON public.document_email_logs;
CREATE POLICY document_email_logs_insert ON public.document_email_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      private.has_permission('settings.notifications.manage')
      OR (document_type = 'payslip' AND (private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.manage')))
      OR (document_type = 'invoice' AND (private.has_permission('finance.invoices.email') OR private.has_permission('finance.invoices.manage')))
    )
    AND (branch_id IS NULL OR private.can_access_branch(branch_id))
  );

DROP POLICY IF EXISTS document_email_logs_update ON public.document_email_logs;
CREATE POLICY document_email_logs_update ON public.document_email_logs
  FOR UPDATE TO authenticated
  USING (
    (
      private.has_permission('settings.notifications.manage')
      OR (document_type = 'payslip' AND (private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.manage')))
      OR (document_type = 'invoice' AND (private.has_permission('finance.invoices.email') OR private.has_permission('finance.invoices.manage')))
    )
    AND (branch_id IS NULL OR private.can_access_branch(branch_id))
  )
  WITH CHECK (
    (
      private.has_permission('settings.notifications.manage')
      OR (document_type = 'payslip' AND (private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.manage')))
      OR (document_type = 'invoice' AND (private.has_permission('finance.invoices.email') OR private.has_permission('finance.invoices.manage')))
    )
    AND (branch_id IS NULL OR private.can_access_branch(branch_id))
  );

-- 4. Professional Multi-line Invoices Extension
ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_invoice_type_check;
ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_invoice_type_check
  CHECK (invoice_type IN ('tuition', 'admission', 'certification', 'service', 'misc'));

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS discount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_terms TEXT,
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS customer_email TEXT,
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS last_emailed_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_idempotency_key
  ON public.invoices(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.create_service_invoice_tx(
  p_student_id UUID,
  p_invoice_type TEXT DEFAULT 'service',
  p_issue_date DATE DEFAULT NULL,
  p_due_date DATE DEFAULT NULL,
  p_tax_mode TEXT DEFAULT 'inclusive',
  p_gst_type TEXT DEFAULT 'intra_state',
  p_place_of_supply_state TEXT DEFAULT NULL,
  p_student_gstin TEXT DEFAULT NULL,
  p_payment_terms TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_items JSONB DEFAULT '[]'::jsonb,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_student RECORD;
  v_existing public.invoices;
  v_issue DATE := COALESCE(p_issue_date, (timezone('Asia/Kolkata', now()))::date);
  v_due DATE := COALESCE(p_due_date, COALESCE(p_issue_date, (timezone('Asia/Kolkata', now()))::date) + 7);
  v_type TEXT := COALESCE(NULLIF(trim(p_invoice_type), ''), 'service');
  v_item JSONB;
  v_desc TEXT;
  v_sac TEXT;
  v_qty INTEGER;
  v_unit_price NUMERIC(12, 2);
  v_discount NUMERIC(12, 2);
  v_gross NUMERIC(12, 2);
  v_net_line NUMERIC(12, 2);
  v_rate NUMERIC(5, 2);
  v_line_taxable NUMERIC(12, 2);
  v_line_tax NUMERIC(12, 2);
  v_line_total NUMERIC(12, 2);
  v_total_subtotal NUMERIC(12, 2) := 0;
  v_total_discount NUMERIC(12, 2) := 0;
  v_total_tax NUMERIC(12, 2) := 0;
  v_cgst NUMERIC(12, 2) := 0;
  v_sgst NUMERIC(12, 2) := 0;
  v_igst NUMERIC(12, 2) := 0;
  v_inv_num TEXT;
  v_je public.journal_entries;
  v_inv public.invoices;
  v_income_coa UUID;
  v_line_no INTEGER := 2;
  v_primary_sac TEXT := '999293';
  v_primary_rate NUMERIC(5, 2) := 18.00;
BEGIN
  IF NOT (private.has_permission('finance.invoices.manage') OR private.has_permission('finance:create')) THEN
    RAISE EXCEPTION 'Missing permission to create invoices';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_existing
    FROM public.invoices
    WHERE idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      IF NOT private.can_access_branch(v_existing.branch_id) THEN
        RAISE EXCEPTION 'Invoice branch access denied';
      END IF;
      RETURN v_existing;
    END IF;
  END IF;

  SELECT id, branch_id, full_name, email, phone
  INTO v_student
  FROM public.students
  WHERE id = p_student_id;

  IF NOT FOUND OR NOT private.can_access_branch(v_student.branch_id) THEN
    RAISE EXCEPTION 'Student not found or branch access denied';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one invoice line item is required';
  END IF;

  IF v_type NOT IN ('tuition', 'admission', 'certification', 'service', 'misc') THEN
    RAISE EXCEPTION 'Invalid invoice type %', v_type;
  END IF;

  -- First pass to validate items & compute totals accurately
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_desc := trim(COALESCE(v_item->>'description', ''));
    v_sac := COALESCE(NULLIF(trim(v_item->>'sacCode'), ''), '999293');
    v_qty := COALESCE((v_item->>'quantity')::integer, 1);
    v_unit_price := ROUND(COALESCE((v_item->>'unitPriceInr')::numeric, 0), 2);
    v_discount := ROUND(COALESCE((v_item->>'discountInr')::numeric, 0), 2);
    v_rate := CASE
      WHEN p_tax_mode = 'exempt' OR p_gst_type = 'exempt' THEN 0
      ELSE ROUND(COALESCE((v_item->>'taxRatePct')::numeric, 18.00), 2)
    END;

    IF length(v_desc) < 2 OR v_qty <= 0 OR v_unit_price <= 0 THEN
      RAISE EXCEPTION 'Each invoice item requires description, positive quantity, and positive unit price';
    END IF;

    v_gross := ROUND(v_qty * v_unit_price, 2);
    IF v_discount < 0 OR v_discount >= v_gross THEN
      RAISE EXCEPTION 'Line discount must be between 0 and less than gross line amount';
    END IF;

    v_net_line := ROUND(v_gross - v_discount, 2);
    IF p_tax_mode = 'exempt' OR p_gst_type = 'exempt' OR v_rate = 0 THEN
      v_line_taxable := v_net_line;
      v_line_tax := 0;
    ELSIF p_tax_mode = 'inclusive' THEN
      v_line_taxable := ROUND(v_net_line / (1 + (v_rate / 100.0)), 2);
      v_line_tax := ROUND(v_net_line - v_line_taxable, 2);
    ELSE
      v_line_taxable := v_net_line;
      v_line_tax := ROUND(v_line_taxable * (v_rate / 100.0), 2);
    END IF;

    v_total_subtotal := v_total_subtotal + v_line_taxable;
    v_total_discount := v_total_discount + v_discount;
    v_total_tax := v_total_tax + v_line_tax;
    v_primary_sac := v_sac;
    v_primary_rate := v_rate;
  END LOOP;

  IF p_gst_type = 'intra_state' AND v_total_tax > 0 THEN
    v_cgst := ROUND(v_total_tax / 2.0, 2);
    v_sgst := v_total_tax - v_cgst;
  ELSIF p_gst_type = 'inter_state' AND v_total_tax > 0 THEN
    v_igst := v_total_tax;
  END IF;

  v_inv_num := public.generate_finance_doc_number('INV', 'public.invoice_number_seq');

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    v_student.branch_id,
    v_issue,
    'Service Invoice ' || v_inv_num || ' — ' || v_student.full_name,
    'invoice',
    v_inv_num,
    'posted',
    (SELECT auth.uid()),
    (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.invoices (
    invoice_number, branch_id, student_id, invoice_type, sac_code,
    tax_mode, gst_type, tax_rate_pct, issue_date, due_date,
    subtotal_inr, discount_inr, tax_inr, cgst_inr, sgst_inr, igst_inr,
    status, place_of_supply_state, student_gstin,
    payment_terms, customer_name, customer_email, customer_phone,
    notes, idempotency_key, journal_entry_id, created_by
  ) VALUES (
    v_inv_num, v_student.branch_id, p_student_id, v_type, v_primary_sac,
    p_tax_mode, p_gst_type, v_primary_rate, v_issue, v_due,
    v_total_subtotal, v_total_discount, v_total_tax, v_cgst, v_sgst, v_igst,
    'pending', NULLIF(trim(COALESCE(p_place_of_supply_state, '')), ''), NULLIF(upper(trim(COALESCE(p_student_gstin, ''))), ''),
    NULLIF(trim(COALESCE(p_payment_terms, '')), ''), v_student.full_name, v_student.email, v_student.phone,
    NULLIF(trim(COALESCE(p_notes, '')), ''), NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), v_je.id, (SELECT auth.uid())
  )
  RETURNING * INTO v_inv;

  UPDATE public.journal_entries SET source_id = v_inv.id WHERE id = v_je.id;

  v_income_coa := CASE
    WHEN v_type IN ('tuition', 'admission') THEN private.coa_id('4100')
    ELSE private.coa_id('4110')
  END;

  INSERT INTO public.journal_lines (
    journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id
  ) VALUES
    (v_je.id, 1, private.coa_id('1200'), v_student.branch_id, v_inv.total_inr, 0, 'Accounts Receivable: ' || v_inv_num, p_student_id),
    (v_je.id, 2, v_income_coa, v_student.branch_id, 0, v_total_subtotal, 'Academy Services: ' || v_inv_num, p_student_id);

  IF v_cgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2110'), v_student.branch_id, 0, v_cgst, 'Output CGST on ' || v_inv_num, p_student_id);
  END IF;
  IF v_sgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2120'), v_student.branch_id, 0, v_sgst, 'Output SGST on ' || v_inv_num, p_student_id);
  END IF;
  IF v_igst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2130'), v_student.branch_id, 0, v_igst, 'Output IGST on ' || v_inv_num, p_student_id);
  END IF;

  -- Second pass to insert invoice_items
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    v_desc := trim(COALESCE(v_item->>'description', ''));
    v_sac := COALESCE(NULLIF(trim(v_item->>'sacCode'), ''), '999293');
    v_qty := COALESCE((v_item->>'quantity')::integer, 1);
    v_unit_price := ROUND(COALESCE((v_item->>'unitPriceInr')::numeric, 0), 2);
    v_discount := ROUND(COALESCE((v_item->>'discountInr')::numeric, 0), 2);
    v_rate := CASE
      WHEN p_tax_mode = 'exempt' OR p_gst_type = 'exempt' THEN 0
      ELSE ROUND(COALESCE((v_item->>'taxRatePct')::numeric, 18.00), 2)
    END;
    v_net_line := ROUND((v_qty * v_unit_price) - v_discount, 2);
    IF p_tax_mode = 'exempt' OR p_gst_type = 'exempt' OR v_rate = 0 THEN
      v_line_taxable := v_net_line;
      v_line_tax := 0;
    ELSIF p_tax_mode = 'inclusive' THEN
      v_line_taxable := ROUND(v_net_line / (1 + (v_rate / 100.0)), 2);
      v_line_tax := ROUND(v_net_line - v_line_taxable, 2);
    ELSE
      v_line_taxable := v_net_line;
      v_line_tax := ROUND(v_line_taxable * (v_rate / 100.0), 2);
    END IF;
    v_line_total := ROUND(v_line_taxable + v_line_tax, 2);

    INSERT INTO public.invoice_items (
      invoice_id, description, sac_code, quantity, unit_price_inr,
      discount_inr, taxable_inr, tax_rate_pct, tax_inr, line_total_inr
    ) VALUES (
      v_inv.id, v_desc, v_sac, v_qty, v_unit_price,
      v_discount, v_line_taxable, v_rate, v_line_tax, v_line_total
    );
  END LOOP;

  RETURN v_inv;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_service_invoice_tx(UUID, TEXT, DATE, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_service_invoice_tx(UUID, TEXT, DATE, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) TO authenticated;

-- 5. Granular Settings & Invoicing Permissions + Anti-Escalation Role Permission RPC
INSERT INTO public.permissions (code, module, action, description) VALUES
  ('settings.general.manage', 'settings', 'general.manage', 'Edit company profile, legal name, GSTIN, and defaults'),
  ('settings.integrations.view', 'settings', 'integrations.view', 'View external integration connectors inside Settings'),
  ('settings.integrations.manage', 'settings', 'integrations.manage', 'Configure external integration credentials inside Settings'),
  ('settings.developer.view', 'settings', 'developer.view', 'Access developer API documentation, diagnostics, and tools'),
  ('settings.notifications.manage', 'settings', 'notifications.manage', 'Configure email delivery providers and view delivery logs'),
  ('finance.invoices.email', 'finance', 'invoices.email', 'Send customer invoice PDFs by email')
ON CONFLICT (code) DO NOTHING;

-- Grant new permissions to super_admin & admin, and finance.invoices.email to accountant
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'settings.general.manage',
  'settings.integrations.view',
  'settings.integrations.manage',
  'settings.developer.view',
  'settings.notifications.manage',
  'finance.invoices.email'
)
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code = 'finance.invoices.email'
WHERE r.slug = 'accountant'
ON CONFLICT DO NOTHING;

-- Anti-escalation atomic role permission sync RPC
CREATE OR REPLACE FUNCTION public.update_role_permissions_tx(
  p_role_id UUID,
  p_permission_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_actor_id UUID := (SELECT auth.uid());
  v_actor_role_id UUID;
  v_actor_role_slug TEXT;
  v_target_role RECORD;
  v_requested UUID[];
  v_old_ids UUID[];
  v_unauthorized_count INTEGER;
  v_manage_roles_perm_id UUID;
BEGIN
  IF v_actor_id IS NULL OR NOT private.has_permission('settings:manage_roles') THEN
    RAISE EXCEPTION 'Missing permission: settings:manage_roles';
  END IF;

  SELECT p.role_id, r.slug INTO v_actor_role_id, v_actor_role_slug
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = v_actor_id;

  SELECT id, slug, name INTO v_target_role
  FROM public.roles
  WHERE id = p_role_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target role not found';
  END IF;

  IF v_target_role.slug = 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin permissions are locked and cannot be modified';
  END IF;

  -- Deduplicate valid permission IDs
  SELECT COALESCE(array_agg(DISTINCT id), ARRAY[]::UUID[])
  INTO v_requested
  FROM public.permissions
  WHERE id = ANY(COALESCE(p_permission_ids, ARRAY[]::UUID[]));

  -- Scope check: non-super_admin cannot grant permissions outside their own authorized scope
  IF v_actor_role_slug <> 'super_admin' THEN
    SELECT COUNT(*) INTO v_unauthorized_count
    FROM unnest(v_requested) AS req_id
    WHERE NOT EXISTS (
      SELECT 1 FROM public.role_permissions arp
      WHERE arp.role_id = v_actor_role_id
        AND arp.permission_id = req_id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.role_permissions existing_rp
      WHERE existing_rp.role_id = p_role_id
        AND existing_rp.permission_id = req_id
    );

    IF v_unauthorized_count > 0 THEN
      RAISE EXCEPTION 'Cannot grant permissions outside your own authorized role scope';
    END IF;
  END IF;

  -- Protect against locking out own settings:manage_roles on own role
  IF p_role_id = v_actor_role_id THEN
    SELECT id INTO v_manage_roles_perm_id FROM public.permissions WHERE code = 'settings:manage_roles';
    IF v_manage_roles_perm_id IS NOT NULL AND NOT (v_manage_roles_perm_id = ANY(v_requested)) THEN
      RAISE EXCEPTION 'Cannot revoke settings:manage_roles from your own active role';
    END IF;
  END IF;

  SELECT COALESCE(array_agg(permission_id ORDER BY permission_id), ARRAY[]::UUID[])
  INTO v_old_ids
  FROM public.role_permissions
  WHERE role_id = p_role_id;

  DELETE FROM public.role_permissions
  WHERE role_id = p_role_id
    AND NOT (permission_id = ANY(v_requested));

  INSERT INTO public.role_permissions (role_id, permission_id)
  SELECT p_role_id, unnest(v_requested)
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'role_id', v_target_role.id,
    'role_slug', v_target_role.slug,
    'previous_count', array_length(v_old_ids, 1),
    'new_count', COALESCE(array_length(v_requested, 1), 0)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_role_permissions_tx(UUID, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_role_permissions_tx(UUID, UUID[]) TO authenticated;

-- End migration
