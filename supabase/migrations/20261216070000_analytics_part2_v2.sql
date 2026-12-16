-- Migration 0023 (Milestone 8 Part 2): Finance, HR, Asset, Management Analytics & Reporting RBAC
-- Reuses general_ledger_v, trial_balance_v, ar_aging_v, ap_aging_v, hr_monthly_attendance_v,
-- payroll_batches, payroll_runs, assets, asset_maintenance, and asset_assignments cleanly.

-- 1. Justified Part 2 Analytics Indexes
CREATE INDEX IF NOT EXISTS idx_payments_branch_status_date ON public.payments(branch_id, status, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_vendor_bills_due_date ON public.vendor_bills(due_date) WHERE status <> 'void' AND balance_inr > 0;
CREATE INDEX IF NOT EXISTS idx_leave_requests_dates_status ON public.leave_requests(start_date, end_date, status);
CREATE INDEX IF NOT EXISTS idx_performance_reviews_cycle_status ON public.performance_reviews(cycle_id, status);
CREATE INDEX IF NOT EXISTS idx_asset_assignments_dates ON public.asset_assignments(assigned_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_asset_maintenance_service_date ON public.asset_maintenance(service_date DESC, status);

-- 2. Granular Part 2 Analytics Permissions
INSERT INTO public.permissions (module, action, code, description) VALUES
  ('analytics', 'finance.view', 'analytics.finance.view', 'View double-entry financial, P&L, cash, receivables and payables analytics'),
  ('analytics', 'hr.view', 'analytics.hr.view', 'View HR headcount, attendance, leave, payroll and performance analytics'),
  ('analytics', 'assets.view', 'analytics.assets.view', 'View asset register, warranty, assignment and maintenance analytics'),
  ('analytics', 'reports.export', 'analytics.reports.export', 'Access central analytics reports and export CSV/XLSX/PDF files'),
  ('analytics', 'management.view', 'analytics.management.view', 'View cross-functional executive management summary dashboard')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'analytics.finance.view', 'analytics.hr.view', 'analytics.assets.view', 'analytics.reports.export', 'analytics.management.view'
)
WHERE r.slug IN ('super_admin', 'admin', 'accountant', 'team_manager') ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN (
  'analytics.hr.view', 'analytics.reports.export', 'analytics.management.view'
)
WHERE r.slug = 'hr_manager' ON CONFLICT DO NOTHING;

-- Allow analytics.assets.view holders (subject to branch isolation) to read asset summary tables
CREATE POLICY "assets_analytics_select" ON public.assets
  FOR SELECT TO authenticated
  USING (private.has_permission('analytics.assets.view') AND private.can_access_branch(branch_id));

CREATE POLICY "asset_maintenance_analytics_select" ON public.asset_maintenance
  FOR SELECT TO authenticated
  USING (private.has_permission('analytics.assets.view') AND private.can_access_branch(branch_id));

CREATE POLICY "asset_assignments_analytics_select" ON public.asset_assignments
  FOR SELECT TO authenticated
  USING (private.has_permission('analytics.assets.view') AND private.can_access_branch(branch_id));

-- 3. Update Overview Summary RPC so Total Revenue / Expenses / Net Profit reconcile with Recognized GL Income/Expense
CREATE OR REPLACE FUNCTION public.get_analytics_overview_summary(
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ,
  p_prev_start TIMESTAMPTZ,
  p_prev_end TIMESTAMPTZ,
  p_branch_id UUID DEFAULT NULL,
  p_course_id UUID DEFAULT NULL,
  p_campaign_id UUID DEFAULT NULL,
  p_source_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_start_date DATE := (p_start AT TIME ZONE 'Asia/Kolkata')::date;
  v_end_date DATE := (p_end AT TIME ZONE 'Asia/Kolkata')::date;
  v_prev_start_date DATE := (p_prev_start AT TIME ZONE 'Asia/Kolkata')::date;
  v_prev_end_date DATE := (p_prev_end AT TIME ZONE 'Asia/Kolkata')::date;
  v_can_crm BOOLEAN := private.has_permission('analytics.crm.view') OR private.has_permission('crm.leads.view') OR private.has_permission('crm.leads.view_all');
  v_can_acad BOOLEAN := private.has_permission('analytics.academics.view') OR private.has_permission('academics.students.view') OR private.has_permission('academics.enrollments.view');
  v_can_fin BOOLEAN := private.has_permission('analytics.finance.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance.invoices.view') OR private.has_permission('finance:read');
  v_can_gl BOOLEAN := private.has_permission('analytics.finance.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance.journals.view') OR private.has_permission('finance:read');
  v_can_hr BOOLEAN := private.has_permission('analytics.hr.view') OR private.has_permission('hr.employees.view') OR private.has_permission('hr:read');
  v_can_mkt BOOLEAN := private.has_permission('analytics.marketing.view') OR private.has_permission('marketing.campaigns.view') OR private.has_permission('marketing.analytics.view');

  v_curr_total_leads BIGINT := NULL;
  v_curr_new_leads BIGINT := NULL;
  v_curr_contacted_leads BIGINT := NULL;
  v_curr_qualified_leads BIGINT := NULL;
  v_prev_total_leads BIGINT := NULL;
  v_prev_new_leads BIGINT := NULL;
  v_prev_contacted_leads BIGINT := NULL;
  v_prev_qualified_leads BIGINT := NULL;

  v_curr_admissions BIGINT := NULL;
  v_prev_admissions BIGINT := NULL;
  v_curr_active_students BIGINT := NULL;
  v_prev_active_students BIGINT := NULL;

  v_curr_revenue NUMERIC := NULL;
  v_prev_revenue NUMERIC := NULL;
  v_curr_outstanding NUMERIC := NULL;
  v_prev_outstanding NUMERIC := NULL;
  v_curr_expenses NUMERIC := NULL;
  v_prev_expenses NUMERIC := NULL;

  v_curr_employees BIGINT := NULL;
  v_prev_employees BIGINT := NULL;

  v_curr_spend NUMERIC := NULL;
  v_prev_spend NUMERIC := NULL;
  v_daily_spend NUMERIC := 0;
  v_prev_daily_spend NUMERIC := 0;
BEGIN
  IF NOT (private.has_permission('analytics.view') OR private.has_permission('analytics.management.view') OR private.has_permission('reports:read')) THEN
    RAISE EXCEPTION 'Forbidden: missing analytics.view permission';
  END IF;

  IF v_can_crm THEN
    SELECT
      COUNT(*) FILTER (WHERE l.created_at >= p_start AND l.created_at <= p_end),
      COUNT(*) FILTER (WHERE l.created_at >= p_start AND l.created_at <= p_end AND l.stage IN ('new_lead', 'assigned')),
      COUNT(*) FILTER (WHERE l.created_at >= p_start AND l.created_at <= p_end AND l.stage IN ('contacted', 'pitched', 'interested', 'follow_up', 'enrolled')),
      COUNT(*) FILTER (WHERE l.created_at >= p_start AND l.created_at <= p_end AND l.stage IN ('interested', 'follow_up', 'enrolled')),
      COUNT(*) FILTER (WHERE l.created_at >= p_prev_start AND l.created_at <= p_prev_end),
      COUNT(*) FILTER (WHERE l.created_at >= p_prev_start AND l.created_at <= p_prev_end AND l.stage IN ('new_lead', 'assigned')),
      COUNT(*) FILTER (WHERE l.created_at >= p_prev_start AND l.created_at <= p_prev_end AND l.stage IN ('contacted', 'pitched', 'interested', 'follow_up', 'enrolled')),
      COUNT(*) FILTER (WHERE l.created_at >= p_prev_start AND l.created_at <= p_prev_end AND l.stage IN ('interested', 'follow_up', 'enrolled'))
    INTO
      v_curr_total_leads, v_curr_new_leads, v_curr_contacted_leads, v_curr_qualified_leads,
      v_prev_total_leads, v_prev_new_leads, v_prev_contacted_leads, v_prev_qualified_leads
    FROM public.leads l
    WHERE l.is_archived = false
      AND (p_branch_id IS NULL OR l.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR l.interested_course_id = p_course_id)
      AND (p_campaign_id IS NULL OR COALESCE(l.initial_campaign_id, l.campaign_id) = p_campaign_id)
      AND (p_source_id IS NULL OR COALESCE(l.initial_source_id, l.source_id) = p_source_id);
  END IF;

  IF v_can_acad THEN
    SELECT
      COUNT(*) FILTER (WHERE e.enrolled_on >= v_start_date AND e.enrolled_on <= v_end_date AND e.status <> 'cancelled'),
      COUNT(*) FILTER (WHERE e.enrolled_on >= v_prev_start_date AND e.enrolled_on <= v_prev_end_date AND e.status <> 'cancelled')
    INTO v_curr_admissions, v_prev_admissions
    FROM public.enrollments e
    JOIN public.students s ON s.id = e.student_id
    WHERE (p_branch_id IS NULL OR s.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR e.course_id = p_course_id);

    SELECT
      COUNT(DISTINCT s.id) FILTER (WHERE s.joined_at <= v_end_date),
      COUNT(DISTINCT s.id) FILTER (WHERE s.joined_at <= v_prev_end_date)
    INTO v_curr_active_students, v_prev_active_students
    FROM public.students s
    LEFT JOIN public.enrollments e ON e.student_id = s.id AND e.status = 'active'
    WHERE s.status = 'active'
      AND (p_branch_id IS NULL OR s.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR e.course_id = p_course_id);
  END IF;

  IF v_can_fin THEN
    -- Recognized Income and Recognized Expenses from Double-Entry General Ledger when available (unless course filter applied)
    IF v_can_gl AND p_course_id IS NULL THEN
      SELECT
        COALESCE(SUM(gl.credit_inr - gl.debit_inr) FILTER (WHERE gl.account_type = 'income' AND gl.entry_date >= v_start_date AND gl.entry_date <= v_end_date), 0),
        COALESCE(SUM(gl.credit_inr - gl.debit_inr) FILTER (WHERE gl.account_type = 'income' AND gl.entry_date >= v_prev_start_date AND gl.entry_date <= v_prev_end_date), 0),
        COALESCE(SUM(gl.debit_inr - gl.credit_inr) FILTER (WHERE gl.account_type = 'expense' AND gl.entry_date >= v_start_date AND gl.entry_date <= v_end_date), 0),
        COALESCE(SUM(gl.debit_inr - gl.credit_inr) FILTER (WHERE gl.account_type = 'expense' AND gl.entry_date >= v_prev_start_date AND gl.entry_date <= v_prev_end_date), 0)
      INTO v_curr_revenue, v_prev_revenue, v_curr_expenses, v_prev_expenses
      FROM public.general_ledger_v gl
      WHERE (p_branch_id IS NULL OR gl.branch_id = p_branch_id);
    ELSE
      SELECT
        COALESCE(SUM(i.total_inr - i.credited_inr) FILTER (WHERE i.issue_date >= v_start_date AND i.issue_date <= v_end_date), 0),
        COALESCE(SUM(i.total_inr - i.credited_inr) FILTER (WHERE i.issue_date >= v_prev_start_date AND i.issue_date <= v_prev_end_date), 0)
      INTO v_curr_revenue, v_prev_revenue
      FROM public.invoices i
      LEFT JOIN public.enrollments e ON e.id = i.enrollment_id
      WHERE i.status NOT IN ('draft', 'void')
        AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
        AND (p_course_id IS NULL OR e.course_id = p_course_id);

      v_curr_expenses := 0;
      v_prev_expenses := 0;
    END IF;

    SELECT
      COALESCE(SUM(GREATEST(i.total_inr - i.paid_inr - i.credited_inr, 0)) FILTER (WHERE i.issue_date <= v_end_date), 0),
      COALESCE(SUM(GREATEST(i.total_inr - i.paid_inr - i.credited_inr, 0)) FILTER (WHERE i.issue_date <= v_prev_end_date), 0)
    INTO v_curr_outstanding, v_prev_outstanding
    FROM public.invoices i
    LEFT JOIN public.enrollments e ON e.id = i.enrollment_id
    WHERE i.status NOT IN ('draft', 'void')
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR e.course_id = p_course_id);
  END IF;

  IF v_can_hr THEN
    SELECT
      COUNT(*) FILTER (WHERE emp.joining_date <= v_end_date),
      COUNT(*) FILTER (WHERE emp.joining_date <= v_prev_end_date)
    INTO v_curr_employees, v_prev_employees
    FROM public.employees emp
    WHERE emp.status IN ('active', 'probation', 'on_leave')
      AND (p_branch_id IS NULL OR emp.branch_id = p_branch_id);
  END IF;

  IF v_can_mkt THEN
    SELECT
      COALESCE(SUM(dm.spend_inr) FILTER (WHERE dm.metric_date >= v_start_date AND dm.metric_date <= v_end_date), 0),
      COALESCE(SUM(dm.spend_inr) FILTER (WHERE dm.metric_date >= v_prev_start_date AND dm.metric_date <= v_prev_end_date), 0)
    INTO v_daily_spend, v_prev_daily_spend
    FROM public.marketing_campaign_daily_metrics dm
    JOIN public.campaigns c ON c.id = dm.campaign_id
    WHERE (p_branch_id IS NULL OR c.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR c.course_id = p_course_id)
      AND (p_campaign_id IS NULL OR c.id = p_campaign_id);

    IF v_daily_spend > 0 THEN
      v_curr_spend := v_daily_spend;
    ELSE
      SELECT COALESCE(SUM(c.spend_inr), 0)
      INTO v_curr_spend
      FROM public.campaigns c
      WHERE c.start_date <= v_end_date
        AND (c.end_date IS NULL OR c.end_date >= v_start_date)
        AND (p_branch_id IS NULL OR c.branch_id = p_branch_id)
        AND (p_course_id IS NULL OR c.course_id = p_course_id)
        AND (p_campaign_id IS NULL OR c.id = p_campaign_id);
    END IF;

    IF v_prev_daily_spend > 0 THEN
      v_prev_spend := v_prev_daily_spend;
    ELSE
      SELECT COALESCE(SUM(c.spend_inr), 0)
      INTO v_prev_spend
      FROM public.campaigns c
      WHERE c.start_date <= v_prev_end_date
        AND (c.end_date IS NULL OR c.end_date >= v_prev_start_date)
        AND (p_branch_id IS NULL OR c.branch_id = p_branch_id)
        AND (p_course_id IS NULL OR c.course_id = p_course_id)
        AND (p_campaign_id IS NULL OR c.id = p_campaign_id);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'permissions', jsonb_build_object(
      'crm', v_can_crm,
      'academics', v_can_acad,
      'finance', v_can_fin,
      'hr', v_can_hr,
      'marketing', v_can_mkt
    ),
    'current', jsonb_build_object(
      'totalLeads', v_curr_total_leads,
      'newLeads', v_curr_new_leads,
      'contactedLeads', v_curr_contacted_leads,
      'qualifiedLeads', v_curr_qualified_leads,
      'totalAdmissions', v_curr_admissions,
      'activeStudents', v_curr_active_students,
      'totalRevenueInr', v_curr_revenue,
      'outstandingFeesInr', v_curr_outstanding,
      'totalExpensesInr', v_curr_expenses,
      'netProfitInr', CASE WHEN v_can_fin THEN COALESCE(v_curr_revenue, 0) - COALESCE(v_curr_expenses, 0) ELSE NULL END,
      'totalEmployees', v_curr_employees,
      'marketingSpendInr', v_curr_spend
    ),
    'previous', jsonb_build_object(
      'totalLeads', v_prev_total_leads,
      'newLeads', v_prev_new_leads,
      'contactedLeads', v_prev_contacted_leads,
      'qualifiedLeads', v_prev_qualified_leads,
      'totalAdmissions', v_prev_admissions,
      'activeStudents', v_prev_active_students,
      'totalRevenueInr', v_prev_revenue,
      'outstandingFeesInr', v_prev_outstanding,
      'totalExpensesInr', v_prev_expenses,
      'netProfitInr', CASE WHEN v_can_fin THEN COALESCE(v_prev_revenue, 0) - COALESCE(v_prev_expenses, 0) ELSE NULL END,
      'totalEmployees', v_prev_employees,
      'marketingSpendInr', v_prev_spend
    )
  );
END;
$$;

-- 4. Finance & Double-Entry Ledger Analytics RPC
CREATE OR REPLACE FUNCTION public.get_finance_analytics_report(
  p_start DATE,
  p_end DATE,
  p_branch_id UUID DEFAULT NULL,
  p_course_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_can_gl BOOLEAN := private.has_permission('finance.reports.view') OR private.has_permission('finance.journals.view') OR private.has_permission('finance:read');
  v_can_ar BOOLEAN := private.has_permission('finance.invoices.view') OR private.has_permission('finance.payments.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance:read');
  v_can_ap BOOLEAN := private.has_permission('finance.payables.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance:read');
  v_can_bank BOOLEAN := private.has_permission('finance.banking.view') OR private.has_permission('finance:read');
  v_can_exp BOOLEAN := private.has_permission('finance.expenses.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance:read');

  v_rec_rev NUMERIC := NULL;
  v_rec_exp NUMERIC := NULL;
  v_gl_debit NUMERIC := 0;
  v_gl_credit NUMERIC := 0;
  v_billed_rev NUMERIC := NULL;
  v_collected_rev NUMERIC := NULL;
  v_outstanding_ar NUMERIC := NULL;
  v_op_expenses NUMERIC := NULL;
  v_ap_total NUMERIC := NULL;
  v_refunds_total NUMERIC := NULL;
  v_cash_balance NUMERIC := NULL;
  v_bank_balance NUMERIC := NULL;
BEGIN
  IF NOT (private.has_permission('analytics.finance.view') OR private.has_permission('finance.reports.view')) THEN
    RAISE EXCEPTION 'Forbidden: missing analytics.finance.view permission';
  END IF;

  IF v_can_gl THEN
    SELECT
      COALESCE(SUM(gl.credit_inr - gl.debit_inr) FILTER (WHERE gl.account_type = 'income' AND gl.entry_date >= p_start AND gl.entry_date <= p_end), 0),
      COALESCE(SUM(gl.debit_inr - gl.credit_inr) FILTER (WHERE gl.account_type = 'expense' AND gl.entry_date >= p_start AND gl.entry_date <= p_end), 0),
      COALESCE(SUM(gl.debit_inr) FILTER (WHERE gl.entry_date >= p_start AND gl.entry_date <= p_end), 0),
      COALESCE(SUM(gl.credit_inr) FILTER (WHERE gl.entry_date >= p_start AND gl.entry_date <= p_end), 0)
    INTO v_rec_rev, v_rec_exp, v_gl_debit, v_gl_credit
    FROM public.general_ledger_v gl
    WHERE (p_branch_id IS NULL OR gl.branch_id = p_branch_id);
  END IF;

  IF v_can_ar THEN
    SELECT COALESCE(SUM(i.total_inr - i.credited_inr), 0)
    INTO v_billed_rev
    FROM public.invoices i
    LEFT JOIN public.enrollments e ON e.id = i.enrollment_id
    WHERE i.status NOT IN ('draft', 'void')
      AND i.issue_date >= p_start AND i.issue_date <= p_end
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR e.course_id = p_course_id);

    SELECT COALESCE(SUM(p.amount_inr - p.refunded_inr), 0)
    INTO v_collected_rev
    FROM public.payments p
    LEFT JOIN public.invoices i ON i.id = p.invoice_id
    LEFT JOIN public.enrollments e ON e.id = i.enrollment_id
    WHERE p.status = 'completed'
      AND (p.payment_date AT TIME ZONE 'Asia/Kolkata')::date >= p_start
      AND (p.payment_date AT TIME ZONE 'Asia/Kolkata')::date <= p_end
      AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR e.course_id = p_course_id);

    SELECT COALESCE(SUM(ar.balance_inr), 0)
    INTO v_outstanding_ar
    FROM public.ar_aging_v ar
    LEFT JOIN public.enrollments e ON e.id = ar.enrollment_id
    WHERE (p_branch_id IS NULL OR ar.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR e.course_id = p_course_id);

    SELECT COALESCE(SUM(sr.amount_inr), 0)
    INTO v_refunds_total
    FROM public.student_refunds sr
    WHERE sr.refund_date >= p_start AND sr.refund_date <= p_end
      AND (p_branch_id IS NULL OR sr.branch_id = p_branch_id);
  END IF;

  IF v_can_exp THEN
    SELECT COALESCE(SUM(ex.amount_inr), 0)
    INTO v_op_expenses
    FROM public.expenses ex
    WHERE ex.status IN ('approved', 'paid')
      AND ex.expense_date >= p_start AND ex.expense_date <= p_end
      AND (p_branch_id IS NULL OR ex.branch_id = p_branch_id);
  END IF;

  IF v_can_ap THEN
    SELECT COALESCE(SUM(ap.balance_inr), 0)
    INTO v_ap_total
    FROM public.ap_aging_v ap
    WHERE (p_branch_id IS NULL OR ap.branch_id = p_branch_id);
  END IF;

  IF v_can_bank THEN
    SELECT
      COALESCE(SUM(bca.current_balance_inr) FILTER (WHERE bca.account_kind = 'cash'), 0),
      COALESCE(SUM(bca.current_balance_inr) FILTER (WHERE bca.account_kind IN ('bank', 'payment_gateway')), 0)
    INTO v_cash_balance, v_bank_balance
    FROM public.bank_cash_accounts bca
    WHERE bca.is_active = true
      AND (p_branch_id IS NULL OR bca.branch_id = p_branch_id);
  END IF;

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'recognizedRevenueInr', v_rec_rev,
      'recognizedExpensesInr', v_rec_exp,
      'netProfitInr', CASE WHEN v_rec_rev IS NOT NULL AND v_rec_exp IS NOT NULL THEN v_rec_rev - v_rec_exp ELSE NULL END,
      'isLedgerBalanced', ABS(v_gl_debit - v_gl_credit) < 0.01,
      'billedRevenueInr', v_billed_rev,
      'collectedRevenueInr', v_collected_rev,
      'outstandingReceivablesInr', v_outstanding_ar,
      'operationalExpensesInr', v_op_expenses,
      'accountsPayableInr', v_ap_total,
      'refundsInr', v_refunds_total,
      'cashBalanceInr', v_cash_balance,
      'bankBalanceInr', v_bank_balance
    ),
    'monthlyTrends', CASE WHEN v_can_gl THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'month', m.ym,
        'recognizedRevenueInr', m.rev,
        'recognizedExpensesInr', m.exp,
        'netProfitInr', m.rev - m.exp
      ) ORDER BY m.ym)
      FROM (
        SELECT
          to_char(gl.entry_date, 'YYYY-MM') AS ym,
          COALESCE(SUM(gl.credit_inr - gl.debit_inr) FILTER (WHERE gl.account_type = 'income'), 0) AS rev,
          COALESCE(SUM(gl.debit_inr - gl.credit_inr) FILTER (WHERE gl.account_type = 'expense'), 0) AS exp
        FROM public.general_ledger_v gl
        WHERE gl.entry_date >= p_start AND gl.entry_date <= p_end
          AND (p_branch_id IS NULL OR gl.branch_id = p_branch_id)
        GROUP BY 1
      ) m
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'courseRevenue', CASE WHEN v_can_ar THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'course', x.cname,
        'billedInr', x.billed,
        'collectedInr', x.paid,
        'outstandingInr', x.outst
      ) ORDER BY x.billed DESC)
      FROM (
        SELECT
          COALESCE(c.title, 'Miscellaneous / Direct') AS cname,
          COALESCE(SUM(i.total_inr - i.credited_inr), 0) AS billed,
          COALESCE(SUM(i.paid_inr), 0) AS paid,
          COALESCE(SUM(GREATEST(i.total_inr - i.paid_inr - i.credited_inr, 0)), 0) AS outst
        FROM public.invoices i
        LEFT JOIN public.enrollments e ON e.id = i.enrollment_id
        LEFT JOIN public.courses c ON c.id = e.course_id
        WHERE i.status NOT IN ('draft', 'void')
          AND i.issue_date >= p_start AND i.issue_date <= p_end
          AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR e.course_id = p_course_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'branchRevenue', CASE WHEN v_can_gl THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'branch', x.bname,
        'recognizedRevenueInr', x.rev,
        'recognizedExpensesInr', x.exp,
        'netProfitInr', x.rev - x.exp
      ) ORDER BY x.rev DESC)
      FROM (
        SELECT
          gl.branch_name AS bname,
          COALESCE(SUM(gl.credit_inr - gl.debit_inr) FILTER (WHERE gl.account_type = 'income'), 0) AS rev,
          COALESCE(SUM(gl.debit_inr - gl.credit_inr) FILTER (WHERE gl.account_type = 'expense'), 0) AS exp
        FROM public.general_ledger_v gl
        WHERE gl.entry_date >= p_start AND gl.entry_date <= p_end
          AND (p_branch_id IS NULL OR gl.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'expenseCategories', CASE WHEN v_can_exp THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'category', x.cat,
        'amountInr', x.amt,
        'count', x.cnt
      ) ORDER BY x.amt DESC)
      FROM (
        SELECT initcap(replace(ex.category, '_', ' ')) AS cat, COALESCE(SUM(ex.amount_inr), 0) AS amt, COUNT(*)::integer AS cnt
        FROM public.expenses ex
        WHERE ex.status IN ('approved', 'paid')
          AND ex.expense_date >= p_start AND ex.expense_date <= p_end
          AND (p_branch_id IS NULL OR ex.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'feeCollectionTrend', CASE WHEN v_can_ar THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'date', x.d_str,
        'collectedInr', x.amt
      ) ORDER BY x.d_str)
      FROM (
        SELECT
          to_char((p.payment_date AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS d_str,
          COALESCE(SUM(p.amount_inr - p.refunded_inr), 0) AS amt
        FROM public.payments p
        LEFT JOIN public.invoices i ON i.id = p.invoice_id
        LEFT JOIN public.enrollments e ON e.id = i.enrollment_id
        WHERE p.status = 'completed'
          AND (p.payment_date AT TIME ZONE 'Asia/Kolkata')::date >= p_start
          AND (p.payment_date AT TIME ZONE 'Asia/Kolkata')::date <= p_end
          AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR e.course_id = p_course_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'receivablesAging', CASE WHEN v_can_ar THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('bucket', x.bucket, 'amountInr', x.amt, 'count', x.cnt))
      FROM (
        SELECT ar.aging_bucket AS bucket, COALESCE(SUM(ar.balance_inr), 0) AS amt, COUNT(*)::integer AS cnt
        FROM public.ar_aging_v ar
        LEFT JOIN public.enrollments e ON e.id = ar.enrollment_id
        WHERE (p_branch_id IS NULL OR ar.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR e.course_id = p_course_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'payablesAging', CASE WHEN v_can_ap THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('bucket', x.bucket, 'amountInr', x.amt, 'count', x.cnt))
      FROM (
        SELECT
          CASE
            WHEN ap.days_past_due <= 0 THEN 'current'
            WHEN ap.days_past_due <= 30 THEN '1_30'
            WHEN ap.days_past_due <= 60 THEN '31_60'
            WHEN ap.days_past_due <= 90 THEN '61_90'
            ELSE 'over_90'
          END AS bucket,
          COALESCE(SUM(ap.balance_inr), 0) AS amt,
          COUNT(*)::integer AS cnt
        FROM public.ap_aging_v ap
        WHERE (p_branch_id IS NULL OR ap.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;

-- 5. HR & Payroll Analytics RPC (Strictly Aggregates — Zero Bank/PAN/Aadhaar/Individual Leakage)
CREATE OR REPLACE FUNCTION public.get_hr_analytics_report(
  p_start DATE,
  p_end DATE,
  p_branch_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_can_emp BOOLEAN := private.has_permission('hr.employees.view') OR private.has_permission('hr:read');
  v_can_att BOOLEAN := private.has_permission('hr.attendance.view') OR private.has_permission('hr:read');
  v_can_leave BOOLEAN := private.has_permission('hr.leave.view') OR private.has_permission('hr:read');
  v_can_payroll BOOLEAN := private.has_permission('hr.payroll.view') OR private.has_permission('hr:payroll_read');
  v_can_reimb BOOLEAN := private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.reimbursements.manage');
  v_can_perf BOOLEAN := private.has_permission('hr.performance.view');

  v_total_emp BIGINT := NULL;
  v_active_emp BIGINT := NULL;
  v_probation_emp BIGINT := NULL;
  v_leave_emp BIGINT := NULL;
  v_exited_emp BIGINT := NULL;

  v_att_total BIGINT := 0;
  v_att_present BIGINT := 0;
  v_att_absent BIGINT := 0;
  v_att_half BIGINT := 0;
  v_att_leave BIGINT := 0;
  v_att_late BIGINT := 0;
  v_att_avg_hrs NUMERIC := NULL;
  v_att_overtime_hrs NUMERIC := 0;

  v_lv_total BIGINT := 0;
  v_lv_pending BIGINT := 0;
  v_lv_approved BIGINT := 0;
  v_lv_rejected BIGINT := 0;
  v_lv_paid_days NUMERIC := 0;
  v_lv_unpaid_days NUMERIC := 0;

  v_pay_batches BIGINT := NULL;
  v_pay_gross NUMERIC := NULL;
  v_pay_deductions NUMERIC := NULL;
  v_pay_net NUMERIC := NULL;

  v_adv_issued NUMERIC := NULL;
  v_adv_outstanding NUMERIC := NULL;
  v_reimb_claimed NUMERIC := NULL;
  v_reimb_paid NUMERIC := NULL;
  v_reimb_pending BIGINT := NULL;

  v_perf_total BIGINT := NULL;
  v_perf_avg NUMERIC := NULL;
BEGIN
  IF NOT (private.has_permission('analytics.hr.view') OR private.has_permission('hr.analytics.view')) THEN
    RAISE EXCEPTION 'Forbidden: missing analytics.hr.view permission';
  END IF;

  IF v_can_emp THEN
    SELECT
      COUNT(*),
      COUNT(*) FILTER (WHERE emp.status = 'active'),
      COUNT(*) FILTER (WHERE emp.status = 'probation'),
      COUNT(*) FILTER (WHERE emp.status = 'on_leave'),
      COUNT(*) FILTER (WHERE emp.status IN ('resigned', 'terminated'))
    INTO v_total_emp, v_active_emp, v_probation_emp, v_leave_emp, v_exited_emp
    FROM public.employees emp
    WHERE (p_branch_id IS NULL OR emp.branch_id = p_branch_id);
  END IF;

  IF v_can_att THEN
    SELECT
      COUNT(*),
      COUNT(*) FILTER (WHERE sa.status = 'present'),
      COUNT(*) FILTER (WHERE sa.status = 'absent'),
      COUNT(*) FILTER (WHERE sa.status = 'half_day'),
      COUNT(*) FILTER (WHERE sa.status = 'on_leave'),
      COUNT(*) FILTER (WHERE sa.late_minutes > 0),
      ROUND(AVG(CASE WHEN sa.working_minutes > 0 THEN sa.working_minutes / 60.0 ELSE NULL END), 2),
      COALESCE(ROUND(SUM(sa.overtime_minutes) / 60.0, 2), 0)
    INTO v_att_total, v_att_present, v_att_absent, v_att_half, v_att_leave, v_att_late, v_att_avg_hrs, v_att_overtime_hrs
    FROM public.staff_attendance sa
    WHERE sa.attendance_date >= p_start AND sa.attendance_date <= p_end
      AND (p_branch_id IS NULL OR sa.branch_id = p_branch_id);
  END IF;

  IF v_can_leave THEN
    SELECT
      COUNT(*),
      COUNT(*) FILTER (WHERE lr.status = 'pending'),
      COUNT(*) FILTER (WHERE lr.status = 'approved'),
      COUNT(*) FILTER (WHERE lr.status = 'rejected'),
      COALESCE(SUM(lr.days_count) FILTER (WHERE lr.status = 'approved' AND lr.is_paid = true), 0),
      COALESCE(SUM(lr.days_count) FILTER (WHERE lr.status = 'approved' AND lr.is_paid = false), 0)
    INTO v_lv_total, v_lv_pending, v_lv_approved, v_lv_rejected, v_lv_paid_days, v_lv_unpaid_days
    FROM public.leave_requests lr
    WHERE lr.start_date <= p_end AND lr.end_date >= p_start
      AND (p_branch_id IS NULL OR lr.branch_id = p_branch_id);
  END IF;

  IF v_can_payroll THEN
    SELECT
      COUNT(*),
      COALESCE(SUM(pb.total_gross_inr), 0),
      COALESCE(SUM(pb.total_deductions_inr), 0),
      COALESCE(SUM(pb.total_net_pay_inr), 0)
    INTO v_pay_batches, v_pay_gross, v_pay_deductions, v_pay_net
    FROM public.payroll_batches pb
    WHERE pb.status IN ('approved', 'paid')
      AND to_date(pb.month_year || '-01', 'YYYY-MM-DD') >= date_trunc('month', p_start)::date
      AND to_date(pb.month_year || '-01', 'YYYY-MM-DD') <= date_trunc('month', p_end)::date
      AND (p_branch_id IS NULL OR pb.branch_id = p_branch_id);

    SELECT
      COALESCE(SUM(sa.amount_inr), 0),
      COALESCE(SUM(sa.balance_inr), 0)
    INTO v_adv_issued, v_adv_outstanding
    FROM public.salary_advances sa
    WHERE sa.status IN ('approved', 'partially_recovered', 'recovered')
      AND (p_branch_id IS NULL OR sa.branch_id = p_branch_id);
  END IF;

  IF v_can_reimb THEN
    SELECT
      COALESCE(SUM(er.amount_inr) FILTER (WHERE er.claim_date >= p_start AND er.claim_date <= p_end), 0),
      COALESCE(SUM(er.amount_inr) FILTER (WHERE er.claim_date >= p_start AND er.claim_date <= p_end AND er.status IN ('approved', 'paid')), 0),
      COUNT(*) FILTER (WHERE er.status = 'pending')
    INTO v_reimb_claimed, v_reimb_paid, v_reimb_pending
    FROM public.employee_reimbursements er
    WHERE (p_branch_id IS NULL OR er.branch_id = p_branch_id);
  END IF;

  IF v_can_perf THEN
    SELECT
      COUNT(*),
      ROUND(AVG(pr.rating_score), 2)
    INTO v_perf_total, v_perf_avg
    FROM public.performance_reviews pr
    WHERE pr.created_at::date >= p_start AND pr.created_at::date <= p_end
      AND (p_branch_id IS NULL OR pr.branch_id = p_branch_id);
  END IF;

  RETURN jsonb_build_object(
    'permissions', jsonb_build_object(
      'employees', v_can_emp,
      'attendance', v_can_att,
      'leave', v_can_leave,
      'payroll', v_can_payroll,
      'reimbursements', v_can_reimb,
      'performance', v_can_perf
    ),
    'summary', jsonb_build_object(
      'totalEmployees', v_total_emp,
      'activeEmployees', v_active_emp,
      'probationEmployees', v_probation_emp,
      'onLeaveEmployees', v_leave_emp,
      'exitedEmployees', v_exited_emp,
      'attendanceRecords', CASE WHEN v_can_att THEN v_att_total ELSE NULL END,
      'presentCount', CASE WHEN v_can_att THEN v_att_present ELSE NULL END,
      'absentCount', CASE WHEN v_can_att THEN v_att_absent ELSE NULL END,
      'halfDayCount', CASE WHEN v_can_att THEN v_att_half ELSE NULL END,
      'onLeaveCount', CASE WHEN v_can_att THEN v_att_leave ELSE NULL END,
      'lateCount', CASE WHEN v_can_att THEN v_att_late ELSE NULL END,
      'avgWorkingHours', v_att_avg_hrs,
      'overtimeHours', CASE WHEN v_can_att THEN v_att_overtime_hrs ELSE NULL END,
      'leaveTotal', CASE WHEN v_can_leave THEN v_lv_total ELSE NULL END,
      'leavePending', CASE WHEN v_can_leave THEN v_lv_pending ELSE NULL END,
      'leaveApproved', CASE WHEN v_can_leave THEN v_lv_approved ELSE NULL END,
      'leaveRejected', CASE WHEN v_can_leave THEN v_lv_rejected ELSE NULL END,
      'leavePaidDays', CASE WHEN v_can_leave THEN v_lv_paid_days ELSE NULL END,
      'leaveUnpaidDays', CASE WHEN v_can_leave THEN v_lv_unpaid_days ELSE NULL END,
      'payrollBatchesCount', v_pay_batches,
      'totalGrossPayrollInr', v_pay_gross,
      'totalPayrollDeductionsInr', v_pay_deductions,
      'totalNetPayrollInr', v_pay_net,
      'advancesIssuedInr', v_adv_issued,
      'advancesOutstandingInr', v_adv_outstanding,
      'reimbursementsClaimedInr', v_reimb_claimed,
      'reimbursementsPaidInr', v_reimb_paid,
      'reimbursementsPendingCount', v_reimb_pending,
      'performanceReviewsTotal', v_perf_total,
      'performanceAvgRating', v_perf_avg
    ),
    'byDepartment', CASE WHEN v_can_emp THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', x.dname, 'count', x.cnt, 'active', x.act) ORDER BY x.cnt DESC)
      FROM (
        SELECT COALESCE(d.name, emp.department, 'Unassigned') AS dname, COUNT(*)::integer AS cnt, COUNT(*) FILTER (WHERE emp.status = 'active')::integer AS act
        FROM public.employees emp
        LEFT JOIN public.departments d ON d.id = emp.department_id
        WHERE (p_branch_id IS NULL OR emp.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'byDesignation', CASE WHEN v_can_emp THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', x.dtitle, 'count', x.cnt) ORDER BY x.cnt DESC)
      FROM (
        SELECT COALESCE(des.title, emp.designation, 'Unassigned') AS dtitle, COUNT(*)::integer AS cnt
        FROM public.employees emp
        LEFT JOIN public.designations des ON des.id = emp.designation_id
        WHERE (p_branch_id IS NULL OR emp.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'byBranch', CASE WHEN v_can_emp THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', x.bname, 'count', x.cnt, 'active', x.act) ORDER BY x.cnt DESC)
      FROM (
        SELECT COALESCE(b.name, 'Main') AS bname, COUNT(*)::integer AS cnt, COUNT(*) FILTER (WHERE emp.status = 'active')::integer AS act
        FROM public.employees emp
        LEFT JOIN public.branches b ON b.id = emp.branch_id
        WHERE (p_branch_id IS NULL OR emp.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'monthlyPayroll', CASE WHEN v_can_payroll THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'month', x.ym,
        'grossInr', x.gross,
        'deductionsInr', x.ded,
        'netPayInr', x.net,
        'employeeCount', x.ecnt
      ) ORDER BY x.ym)
      FROM (
        SELECT
          pb.month_year AS ym,
          COALESCE(SUM(pb.total_gross_inr), 0) AS gross,
          COALESCE(SUM(pb.total_deductions_inr), 0) AS ded,
          COALESCE(SUM(pb.total_net_pay_inr), 0) AS net,
          COALESCE(SUM(pb.employee_count), 0)::integer AS ecnt
        FROM public.payroll_batches pb
        WHERE pb.status IN ('approved', 'paid')
          AND to_date(pb.month_year || '-01', 'YYYY-MM-DD') >= date_trunc('month', p_start)::date
          AND to_date(pb.month_year || '-01', 'YYYY-MM-DD') <= date_trunc('month', p_end)::date
          AND (p_branch_id IS NULL OR pb.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'departmentPayroll', CASE WHEN v_can_payroll THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'department', x.dname,
        'grossInr', x.gross,
        'netPayInr', x.net,
        'runsCount', x.rcnt
      ) ORDER BY x.net DESC)
      FROM (
        SELECT
          COALESCE(d.name, emp.department, 'Unassigned') AS dname,
          COALESCE(SUM(pr.basic_inr + pr.hra_inr + pr.allowances_inr + pr.other_allowances_inr + pr.incentives_inr + pr.overtime_pay_inr + pr.reimbursements_inr), 0) AS gross,
          COALESCE(SUM(pr.net_pay_inr), 0) AS net,
          COUNT(*)::integer AS rcnt
        FROM public.payroll_runs pr
        JOIN public.payroll_batches pb ON pb.id = pr.payroll_batch_id AND pb.status IN ('approved', 'paid')
        JOIN public.employees emp ON emp.id = pr.employee_id
        LEFT JOIN public.departments d ON d.id = emp.department_id
        WHERE to_date(pr.month_year || '-01', 'YYYY-MM-DD') >= date_trunc('month', p_start)::date
          AND to_date(pr.month_year || '-01', 'YYYY-MM-DD') <= date_trunc('month', p_end)::date
          AND (p_branch_id IS NULL OR pr.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'performanceByStatus', CASE WHEN v_can_perf THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object('status', x.st, 'count', x.cnt))
      FROM (
        SELECT pr.status AS st, COUNT(*)::integer AS cnt
        FROM public.performance_reviews pr
        WHERE pr.created_at::date >= p_start AND pr.created_at::date <= p_end
          AND (p_branch_id IS NULL OR pr.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;

-- 6. Asset & Equipment Analytics RPC
CREATE OR REPLACE FUNCTION public.get_asset_analytics_report(
  p_start DATE,
  p_end DATE,
  p_branch_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_today DATE := timezone('Asia/Kolkata', now())::date;
  v_total BIGINT := 0;
  v_available BIGINT := 0;
  v_assigned BIGINT := 0;
  v_maintenance BIGINT := 0;
  v_retired BIGINT := 0;
  v_purchase_val NUMERIC := 0;
  v_maint_cost NUMERIC := 0;
  v_exp_30 BIGINT := 0;
  v_exp_60 BIGINT := 0;
  v_expired BIGINT := 0;
  v_active_assign BIGINT := 0;
  v_returned_assign BIGINT := 0;
BEGIN
  IF NOT (private.has_permission('analytics.assets.view') OR private.has_permission('assets.dashboard.view')) THEN
    RAISE EXCEPTION 'Forbidden: missing analytics.assets.view permission';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE a.status = 'available'),
    COUNT(*) FILTER (WHERE a.status IN ('assigned', 'allocated')),
    COUNT(*) FILTER (WHERE a.status = 'maintenance'),
    COUNT(*) FILTER (WHERE a.status IN ('retired', 'disposed')),
    COALESCE(SUM(a.purchase_cost_inr), 0),
    COUNT(*) FILTER (WHERE COALESCE(a.warranty_end_date, a.warranty_expiry) BETWEEN v_today AND (v_today + 30)),
    COUNT(*) FILTER (WHERE COALESCE(a.warranty_end_date, a.warranty_expiry) BETWEEN v_today AND (v_today + 60)),
    COUNT(*) FILTER (WHERE COALESCE(a.warranty_end_date, a.warranty_expiry) < v_today)
  INTO v_total, v_available, v_assigned, v_maintenance, v_retired, v_purchase_val, v_exp_30, v_exp_60, v_expired
  FROM public.assets a
  WHERE COALESCE(a.is_archived, false) = false
    AND (p_branch_id IS NULL OR a.branch_id = p_branch_id);

  SELECT COALESCE(SUM(am.repair_cost_inr), 0)
  INTO v_maint_cost
  FROM public.asset_maintenance am
  WHERE am.status <> 'cancelled'
    AND COALESCE(am.service_date, am.scheduled_date, am.created_at::date) >= p_start
    AND COALESCE(am.service_date, am.scheduled_date, am.created_at::date) <= p_end
    AND (p_branch_id IS NULL OR am.branch_id = p_branch_id);

  SELECT
    COUNT(*) FILTER (WHERE aa.status = 'active'),
    COUNT(*) FILTER (WHERE aa.status IN ('returned', 'transferred'))
  INTO v_active_assign, v_returned_assign
  FROM public.asset_assignments aa
  WHERE aa.assigned_date >= p_start AND aa.assigned_date <= p_end
    AND (p_branch_id IS NULL OR aa.branch_id = p_branch_id);

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'totalAssets', v_total,
      'availableAssets', v_available,
      'assignedAssets', v_assigned,
      'maintenanceAssets', v_maintenance,
      'retiredAssets', v_retired,
      'totalPurchaseValueInr', v_purchase_val,
      'maintenanceExpensesInr', v_maint_cost,
      'expiring30Count', v_exp_30,
      'expiring60Count', v_exp_60,
      'expiredWarrantyCount', v_expired,
      'activeAssignmentsInPeriod', v_active_assign,
      'returnedAssignmentsInPeriod', v_returned_assign
    ),
    'byCategory', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'category', x.cname,
        'count', x.cnt,
        'purchaseValueInr', x.val
      ) ORDER BY x.cnt DESC)
      FROM (
        SELECT COALESCE(ac.name, initcap(replace(a.category, '_', ' ')), 'Other') AS cname, COUNT(*)::integer AS cnt, COALESCE(SUM(a.purchase_cost_inr), 0) AS val
        FROM public.assets a
        LEFT JOIN public.asset_categories ac ON ac.id = a.category_id
        WHERE COALESCE(a.is_archived, false) = false
          AND (p_branch_id IS NULL OR a.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb),
    'byBranch', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'branch', x.bname,
        'count', x.cnt,
        'assigned', x.asg,
        'maintenance', x.mnt,
        'purchaseValueInr', x.val
      ) ORDER BY x.cnt DESC)
      FROM (
        SELECT
          COALESCE(b.name, 'Unassigned Branch') AS bname,
          COUNT(*)::integer AS cnt,
          COUNT(*) FILTER (WHERE a.status IN ('assigned', 'allocated'))::integer AS asg,
          COUNT(*) FILTER (WHERE a.status = 'maintenance')::integer AS mnt,
          COALESCE(SUM(a.purchase_cost_inr), 0) AS val
        FROM public.assets a
        LEFT JOIN public.branches b ON b.id = a.branch_id
        WHERE COALESCE(a.is_archived, false) = false
          AND (p_branch_id IS NULL OR a.branch_id = p_branch_id)
        GROUP BY 1
      ) x
    ), '[]'::jsonb),
    'warrantyAlerts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'assetCode', COALESCE(a.asset_code, a.asset_tag),
        'assetName', COALESCE(a.asset_name, a.name),
        'branchName', COALESCE(b.name, 'Main'),
        'warrantyProvider', COALESCE(a.warranty_provider, '—'),
        'expiryDate', COALESCE(a.warranty_end_date, a.warranty_expiry),
        'daysRemaining', (COALESCE(a.warranty_end_date, a.warranty_expiry) - v_today)
      ) ORDER BY COALESCE(a.warranty_end_date, a.warranty_expiry) ASC)
      FROM public.assets a
      LEFT JOIN public.branches b ON b.id = a.branch_id
      WHERE COALESCE(a.is_archived, false) = false
        AND COALESCE(a.warranty_end_date, a.warranty_expiry) IS NOT NULL
        AND COALESCE(a.warranty_end_date, a.warranty_expiry) <= (v_today + 60)
        AND (p_branch_id IS NULL OR a.branch_id = p_branch_id)
      LIMIT 15
    ), '[]'::jsonb),
    'recentAssignments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'assetCode', COALESCE(a.asset_code, a.asset_tag),
        'assetName', COALESCE(a.asset_name, a.name),
        'employeeName', COALESCE(e.full_name, e.employee_code, 'Staff'),
        'assignedDate', aa.assigned_date,
        'returnedDate', aa.returned_date,
        'status', aa.status,
        'issuedCondition', aa.issued_condition,
        'returnedCondition', aa.returned_condition
      ) ORDER BY aa.assigned_date DESC, aa.created_at DESC)
      FROM public.asset_assignments aa
      JOIN public.assets a ON a.id = aa.asset_id
      LEFT JOIN public.employees e ON e.id = aa.employee_id
      WHERE (p_branch_id IS NULL OR aa.branch_id = p_branch_id)
      LIMIT 15
    ), '[]'::jsonb)
  );
END;
$$;
