-- Migration 0022 (Milestone 8 Part 1): Advanced Analytics Foundation, Indexes, SECURITY INVOKER Views, RPCs & Permissions
-- Preserves all existing CRM, Academics, Finance, HR & Marketing tables/workflows.

-- 1. Analytics Performance Indexes
CREATE INDEX IF NOT EXISTS idx_leads_initial_source_id ON public.leads(initial_source_id) WHERE initial_source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_leads_converted_at ON public.leads(converted_at DESC) WHERE converted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_follow_ups_status_sched ON public.follow_ups(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_students_joined_at ON public.students(joined_at DESC);
CREATE INDEX IF NOT EXISTS idx_enrollments_enrolled_on ON public.enrollments(enrolled_on DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_issue_date ON public.invoices(issue_date DESC) WHERE status <> 'void';
CREATE INDEX IF NOT EXISTS idx_expenses_status_date ON public.expenses(status, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_assessment_submissions_status_graded ON public.assessment_submissions(assessment_id, status);
CREATE INDEX IF NOT EXISTS idx_student_certificates_issued_on ON public.student_certificates(issued_on DESC) WHERE status = 'issued';

-- 2. Granular Analytics RBAC Permissions
INSERT INTO public.permissions (module, action, code, description) VALUES
  ('analytics', 'view', 'analytics.view', 'View centralized analytics overview dashboard'),
  ('analytics', 'crm.view', 'analytics.crm.view', 'View CRM funnel, response time, and counselor analytics'),
  ('analytics', 'academics.view', 'analytics.academics.view', 'View student, batch occupancy, attendance, and assessment analytics'),
  ('analytics', 'marketing.view', 'analytics.marketing.view', 'View marketing spend, attribution, CPL, CPA, and ROAS analytics')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code LIKE 'analytics.%'
WHERE r.slug IN ('super_admin', 'admin', 'team_manager') ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('analytics.view', 'analytics.crm.view', 'analytics.marketing.view')
WHERE r.slug = 'counselor' ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('analytics.view', 'analytics.academics.view')
WHERE r.slug = 'trainer' ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('analytics.view', 'analytics.marketing.view')
WHERE r.slug = 'accountant' ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('analytics.view')
WHERE r.slug = 'hr_manager' ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r JOIN public.permissions p ON p.code IN ('analytics.view', 'analytics.crm.view', 'analytics.academics.view')
WHERE r.slug = 'viewer' ON CONFLICT DO NOTHING;

CREATE POLICY "campaigns_analytics_select" ON public.campaigns
  FOR SELECT TO authenticated
  USING (
    private.has_permission('analytics.marketing.view')
    OR private.has_permission('analytics.crm.view')
    OR private.has_permission('analytics.view')
  );

-- 3. SECURITY INVOKER Views (Automatic PostgreSQL RLS & Branch Isolation)
CREATE OR REPLACE VIEW public.analytics_lead_funnel_v
WITH (security_invoker = true) AS
SELECT
  l.id,
  l.lead_code,
  l.full_name,
  l.stage,
  l.priority,
  l.source,
  COALESCE(l.initial_source_id, l.source_id) AS effective_source_id,
  COALESCE(ls_init.name, ls_curr.name, initcap(replace(l.source, '_', ' '))) AS initial_source_name,
  COALESCE(l.initial_campaign_id, l.campaign_id) AS effective_campaign_id,
  COALESCE(c_init.name, c_curr.name, l.utm_campaign, 'Unattributed / Direct') AS initial_campaign_name,
  COALESCE(c_init.platform, c_curr.platform, l.source) AS campaign_platform,
  l.utm_source,
  l.utm_medium,
  l.utm_campaign,
  l.landing_page,
  l.referrer,
  l.interested_course_id,
  co.title AS course_title,
  l.branch_id,
  br.name AS branch_name,
  l.assigned_to,
  p.full_name AS counselor_name,
  l.lost_reason,
  l.converted_student_id,
  l.converted_at,
  l.created_at,
  (
    SELECT ROUND(EXTRACT(EPOCH FROM (LEAST(
      COALESCE((SELECT MIN(la.created_at) FROM public.lead_activities la WHERE la.lead_id = l.id AND la.activity_type <> 'created'), 'infinity'::timestamptz),
      COALESCE((SELECT MIN(fu.created_at) FROM public.follow_ups fu WHERE fu.lead_id = l.id), 'infinity'::timestamptz)
    ) - l.created_at)) / 3600.0, 2)
  ) AS response_hours_raw,
  CASE
    WHEN l.converted_at IS NOT NULL THEN ROUND(EXTRACT(EPOCH FROM (l.converted_at - l.created_at)) / 86400.0, 2)
    ELSE NULL
  END AS conversion_days
FROM public.leads l
LEFT JOIN public.lead_sources ls_init ON ls_init.id = l.initial_source_id
LEFT JOIN public.lead_sources ls_curr ON ls_curr.id = l.source_id
LEFT JOIN public.campaigns c_init ON c_init.id = l.initial_campaign_id
LEFT JOIN public.campaigns c_curr ON c_curr.id = l.campaign_id
LEFT JOIN public.courses co ON co.id = l.interested_course_id
LEFT JOIN public.branches br ON br.id = l.branch_id
LEFT JOIN public.profiles p ON p.id = l.assigned_to
WHERE l.is_archived = false;

CREATE OR REPLACE VIEW public.analytics_batch_occupancy_v
WITH (security_invoker = true) AS
SELECT
  b.id AS batch_id,
  b.code AS batch_code,
  b.name AS batch_name,
  b.course_id,
  c.title AS course_title,
  b.branch_id,
  br.name AS branch_name,
  b.trainer_id,
  p.full_name AS trainer_name,
  b.mode,
  b.status,
  b.start_date,
  b.end_date,
  b.capacity,
  COUNT(e.id) FILTER (WHERE e.status = 'active')::integer AS active_enrolled,
  COUNT(e.id) FILTER (WHERE e.status = 'completed')::integer AS completed_enrolled,
  CASE
    WHEN b.capacity > 0 THEN ROUND((COUNT(e.id) FILTER (WHERE e.status = 'active')::numeric / b.capacity::numeric) * 100.0, 2)
    ELSE 0::numeric(5,2)
  END AS occupancy_pct
FROM public.batches b
JOIN public.courses c ON c.id = b.course_id
LEFT JOIN public.branches br ON br.id = b.branch_id
LEFT JOIN public.profiles p ON p.id = b.trainer_id
LEFT JOIN public.enrollments e ON e.batch_id = b.id
GROUP BY b.id, c.title, br.name, p.full_name;

CREATE OR REPLACE VIEW public.analytics_academics_summary_v
WITH (security_invoker = true) AS
SELECT
  spv.*,
  e.enrolled_on,
  s.status AS student_status,
  s.joined_at,
  br.name AS branch_name
FROM public.student_progress_v spv
JOIN public.enrollments e ON e.id = spv.enrollment_id
JOIN public.students s ON s.id = spv.student_id
LEFT JOIN public.branches br ON br.id = spv.branch_id;

-- 4. Server-Side Aggregation RPCs (SECURITY INVOKER — Respects User RLS & Branch Access)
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
  v_can_fin BOOLEAN := private.has_permission('finance.reports.view') OR private.has_permission('finance.invoices.view') OR private.has_permission('finance:read');
  v_can_hr BOOLEAN := private.has_permission('hr.employees.view') OR private.has_permission('hr:read');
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
  IF NOT (private.has_permission('analytics.view') OR private.has_permission('reports:read')) THEN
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
    SELECT
      COALESCE(SUM(i.paid_inr) FILTER (WHERE i.issue_date >= v_start_date AND i.issue_date <= v_end_date), 0),
      COALESCE(SUM(i.paid_inr) FILTER (WHERE i.issue_date >= v_prev_start_date AND i.issue_date <= v_prev_end_date), 0),
      COALESCE(SUM(GREATEST(i.total_inr - i.paid_inr - i.credited_inr, 0)) FILTER (WHERE i.issue_date <= v_end_date), 0),
      COALESCE(SUM(GREATEST(i.total_inr - i.paid_inr - i.credited_inr, 0)) FILTER (WHERE i.issue_date <= v_prev_end_date), 0)
    INTO v_curr_revenue, v_prev_revenue, v_curr_outstanding, v_prev_outstanding
    FROM public.invoices i
    LEFT JOIN public.enrollments e ON e.id = i.enrollment_id
    WHERE i.status <> 'void'
      AND (p_branch_id IS NULL OR i.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR e.course_id = p_course_id);

    IF p_course_id IS NULL THEN
      SELECT
        COALESCE(SUM(ex.amount_inr) FILTER (WHERE ex.expense_date >= v_start_date AND ex.expense_date <= v_end_date), 0),
        COALESCE(SUM(ex.amount_inr) FILTER (WHERE ex.expense_date >= v_prev_start_date AND ex.expense_date <= v_prev_end_date), 0)
      INTO v_curr_expenses, v_prev_expenses
      FROM public.expenses ex
      WHERE ex.status IN ('approved', 'paid')
        AND (p_branch_id IS NULL OR ex.branch_id = p_branch_id);
    ELSE
      v_curr_expenses := 0;
      v_prev_expenses := 0;
    END IF;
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

CREATE OR REPLACE FUNCTION public.get_crm_analytics_report(
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ,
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
  v_total_leads BIGINT := 0;
  v_qualified_leads BIGINT := 0;
  v_enrolled_leads BIGINT := 0;
  v_lost_leads BIGINT := 0;
  v_avg_response_hrs NUMERIC := NULL;
  v_avg_conv_days NUMERIC := NULL;
  v_fu_total BIGINT := 0;
  v_fu_completed BIGINT := 0;
  v_fu_overdue BIGINT := 0;
  v_fu_pending BIGINT := 0;
BEGIN
  IF NOT (private.has_permission('analytics.crm.view') OR private.has_permission('analytics.view')) THEN
    RAISE EXCEPTION 'Forbidden: missing analytics.crm.view permission';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE f.stage IN ('interested', 'follow_up', 'enrolled')),
    COUNT(*) FILTER (WHERE f.converted_student_id IS NOT NULL OR f.stage = 'enrolled'),
    COUNT(*) FILTER (WHERE f.stage IN ('lost', 'not_interested')),
    ROUND(AVG(CASE WHEN f.response_hours_raw IS NOT NULL AND f.response_hours_raw >= 0 AND f.response_hours_raw < 10000 THEN f.response_hours_raw ELSE NULL END), 2),
    ROUND(AVG(CASE WHEN f.conversion_days IS NOT NULL AND f.conversion_days >= 0 THEN f.conversion_days ELSE NULL END), 2)
  INTO v_total_leads, v_qualified_leads, v_enrolled_leads, v_lost_leads, v_avg_response_hrs, v_avg_conv_days
  FROM public.analytics_lead_funnel_v f
  WHERE f.created_at >= p_start AND f.created_at <= p_end
    AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
    AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
    AND (p_source_id IS NULL OR f.effective_source_id = p_source_id);

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE fu.status = 'completed'),
    COUNT(*) FILTER (WHERE fu.status = 'pending' AND fu.scheduled_at < timezone('utc', now())),
    COUNT(*) FILTER (WHERE fu.status = 'pending')
  INTO v_fu_total, v_fu_completed, v_fu_overdue, v_fu_pending
  FROM public.follow_ups fu
  JOIN public.leads l ON l.id = fu.lead_id
  WHERE l.is_archived = false
    AND fu.scheduled_at >= p_start AND fu.scheduled_at <= p_end
    AND (p_branch_id IS NULL OR l.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR l.interested_course_id = p_course_id)
    AND (p_campaign_id IS NULL OR COALESCE(l.initial_campaign_id, l.campaign_id) = p_campaign_id)
    AND (p_source_id IS NULL OR COALESCE(l.initial_source_id, l.source_id) = p_source_id);

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'totalLeads', v_total_leads,
      'qualifiedLeads', v_qualified_leads,
      'enrolledAdmissions', v_enrolled_leads,
      'lostLeads', v_lost_leads,
      'leadConversionRatePct', CASE WHEN v_total_leads > 0 THEN ROUND((v_qualified_leads::numeric * 100.0) / v_total_leads, 2) ELSE 0 END,
      'leadToAdmissionRatePct', CASE WHEN v_total_leads > 0 THEN ROUND((v_enrolled_leads::numeric * 100.0) / v_total_leads, 2) ELSE 0 END,
      'avgResponseHours', v_avg_response_hrs,
      'avgConversionDays', v_avg_conv_days,
      'followupsTotal', v_fu_total,
      'followupsCompleted', v_fu_completed,
      'followupsPending', v_fu_pending,
      'followupsOverdue', v_fu_overdue,
      'followupCompletionRatePct', CASE WHEN v_fu_total > 0 THEN ROUND((v_fu_completed::numeric * 100.0) / v_fu_total, 2) ELSE 0 END
    ),
    'byStage', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('stage', s.stage, 'count', s.cnt))
      FROM (
        SELECT stage, COUNT(*)::integer AS cnt
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY stage
      ) s
    ), '[]'::jsonb),
    'bySource', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', x.initial_source_name, 'count', x.cnt, 'enrolled', x.enr) ORDER BY x.cnt DESC)
      FROM (
        SELECT initial_source_name, COUNT(*)::integer AS cnt, COUNT(*) FILTER (WHERE converted_student_id IS NOT NULL OR stage = 'enrolled')::integer AS enr
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY initial_source_name
      ) x
    ), '[]'::jsonb),
    'byCampaign', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', x.initial_campaign_name, 'count', x.cnt, 'enrolled', x.enr) ORDER BY x.cnt DESC)
      FROM (
        SELECT initial_campaign_name, COUNT(*)::integer AS cnt, COUNT(*) FILTER (WHERE converted_student_id IS NOT NULL OR stage = 'enrolled')::integer AS enr
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY initial_campaign_name
        LIMIT 12
      ) x
    ), '[]'::jsonb),
    'byCourse', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', x.cname, 'count', x.cnt, 'enrolled', x.enr) ORDER BY x.cnt DESC)
      FROM (
        SELECT COALESCE(course_title, 'Unspecified Course') AS cname, COUNT(*)::integer AS cnt, COUNT(*) FILTER (WHERE converted_student_id IS NOT NULL OR stage = 'enrolled')::integer AS enr
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY COALESCE(course_title, 'Unspecified Course')
        LIMIT 12
      ) x
    ), '[]'::jsonb),
    'byBranch', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('label', x.bname, 'count', x.cnt, 'enrolled', x.enr) ORDER BY x.cnt DESC)
      FROM (
        SELECT COALESCE(branch_name, 'Unassigned Branch') AS bname, COUNT(*)::integer AS cnt, COUNT(*) FILTER (WHERE converted_student_id IS NOT NULL OR stage = 'enrolled')::integer AS enr
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY COALESCE(branch_name, 'Unassigned Branch')
      ) x
    ), '[]'::jsonb),
    'byCounselor', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'counselor', x.cname,
        'assigned', x.cnt,
        'contacted', x.contacted,
        'qualified', x.qualified,
        'enrolled', x.enr,
        'conversionRatePct', CASE WHEN x.cnt > 0 THEN ROUND((x.enr::numeric * 100.0) / x.cnt, 2) ELSE 0 END,
        'avgResponseHours', x.avg_resp
      ) ORDER BY x.cnt DESC)
      FROM (
        SELECT
          COALESCE(counselor_name, 'Unassigned') AS cname,
          COUNT(*)::integer AS cnt,
          COUNT(*) FILTER (WHERE stage IN ('contacted','pitched','interested','follow_up','enrolled'))::integer AS contacted,
          COUNT(*) FILTER (WHERE stage IN ('interested','follow_up','enrolled'))::integer AS qualified,
          COUNT(*) FILTER (WHERE converted_student_id IS NOT NULL OR stage = 'enrolled')::integer AS enr,
          ROUND(AVG(CASE WHEN response_hours_raw IS NOT NULL AND response_hours_raw >= 0 AND response_hours_raw < 10000 THEN response_hours_raw ELSE NULL END), 2) AS avg_resp
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY COALESCE(counselor_name, 'Unassigned')
      ) x
    ), '[]'::jsonb),
    'lostReasons', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('reason', x.reason, 'count', x.cnt) ORDER BY x.cnt DESC)
      FROM (
        SELECT COALESCE(NULLIF(trim(lost_reason), ''), CASE WHEN stage = 'not_interested' THEN 'Not Interested' ELSE 'Unspecified Reason' END) AS reason, COUNT(*)::integer AS cnt
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND f.stage IN ('lost', 'not_interested')
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY 1
        LIMIT 10
      ) x
    ), '[]'::jsonb),
    'dailyTrend', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('date', d.day_str, 'leads', d.leads_cnt, 'admissions', d.enr_cnt) ORDER BY d.day_str)
      FROM (
        SELECT
          to_char((created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS day_str,
          COUNT(*)::integer AS leads_cnt,
          COUNT(*) FILTER (WHERE converted_student_id IS NOT NULL OR stage = 'enrolled')::integer AS enr_cnt
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY 1
      ) d
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_academics_analytics_report(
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
  v_total_students BIGINT := 0;
  v_active_students BIGINT := 0;
  v_completed_students BIGINT := 0;
  v_dropped_students BIGINT := 0;
  v_new_admissions BIGINT := 0;
  v_att_total BIGINT := 0;
  v_att_present BIGINT := 0;
  v_graded_count BIGINT := 0;
  v_passed_count BIGINT := 0;
  v_assess_avg NUMERIC := NULL;
  v_enr_total BIGINT := 0;
  v_enr_completed BIGINT := 0;
  v_certs_issued BIGINT := 0;
BEGIN
  IF NOT (private.has_permission('analytics.academics.view') OR private.has_permission('analytics.view')) THEN
    RAISE EXCEPTION 'Forbidden: missing analytics.academics.view permission';
  END IF;

  SELECT
    COUNT(DISTINCT s.id),
    COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'active'),
    COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'completed'),
    COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'dropped')
  INTO v_total_students, v_active_students, v_completed_students, v_dropped_students
  FROM public.students s
  LEFT JOIN public.enrollments e ON e.student_id = s.id AND e.status <> 'cancelled'
  WHERE (p_branch_id IS NULL OR s.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR e.course_id = p_course_id);

  SELECT
    COUNT(*) FILTER (WHERE e.enrolled_on >= p_start AND e.enrolled_on <= p_end AND e.status <> 'cancelled'),
    COUNT(*) FILTER (WHERE e.status <> 'cancelled'),
    COUNT(*) FILTER (WHERE e.status = 'completed')
  INTO v_new_admissions, v_enr_total, v_enr_completed
  FROM public.enrollments e
  JOIN public.students s ON s.id = e.student_id
  WHERE (p_branch_id IS NULL OR s.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR e.course_id = p_course_id);

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE sa.status IN ('present', 'late'))
  INTO v_att_total, v_att_present
  FROM public.student_attendance sa
  JOIN public.batches b ON b.id = sa.batch_id
  WHERE sa.session_date >= p_start AND sa.session_date <= p_end
    AND (p_branch_id IS NULL OR b.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR b.course_id = p_course_id);

  SELECT
    COUNT(*) FILTER (WHERE sub.status = 'graded'),
    COUNT(*) FILTER (WHERE sub.status = 'graded' AND sub.marks_obtained >= a.passing_marks),
    ROUND(AVG(CASE WHEN sub.status = 'graded' AND a.max_marks > 0 THEN (sub.marks_obtained / a.max_marks) * 100.0 ELSE NULL END), 2)
  INTO v_graded_count, v_passed_count, v_assess_avg
  FROM public.assessment_submissions sub
  JOIN public.assessments a ON a.id = sub.assessment_id
  JOIN public.batches b ON b.id = a.batch_id
  WHERE sub.created_at::date >= p_start AND sub.created_at::date <= p_end
    AND (p_branch_id IS NULL OR b.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR a.course_id = p_course_id);

  SELECT COUNT(*)
  INTO v_certs_issued
  FROM public.student_certificates sc
  JOIN public.enrollments e ON e.id = sc.enrollment_id
  JOIN public.batches b ON b.id = e.batch_id
  WHERE sc.status = 'issued'
    AND sc.issued_on >= p_start AND sc.issued_on <= p_end
    AND (p_branch_id IS NULL OR b.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR sc.course_id = p_course_id);

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'totalStudents', v_total_students,
      'newAdmissions', v_new_admissions,
      'activeStudents', v_active_students,
      'completedStudents', v_completed_students,
      'droppedStudents', v_dropped_students,
      'attendanceTotalMarked', v_att_total,
      'attendancePct', CASE WHEN v_att_total > 0 THEN ROUND((v_att_present::numeric * 100.0) / v_att_total, 2) ELSE NULL END,
      'assessmentGradedCount', v_graded_count,
      'assessmentAvgPct', v_assess_avg,
      'assessmentPassRatePct', CASE WHEN v_graded_count > 0 THEN ROUND((v_passed_count::numeric * 100.0) / v_graded_count, 2) ELSE NULL END,
      'courseCompletionRatePct', CASE WHEN v_enr_total > 0 THEN ROUND((v_enr_completed::numeric * 100.0) / v_enr_total, 2) ELSE 0 END,
      'certificatesIssued', v_certs_issued
    ),
    'byCourse', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'course', x.title,
        'students', x.students_cnt,
        'active', x.active_cnt,
        'completed', x.comp_cnt
      ) ORDER BY x.students_cnt DESC)
      FROM (
        SELECT
          c.title,
          COUNT(DISTINCT e.student_id) FILTER (WHERE e.status <> 'cancelled')::integer AS students_cnt,
          COUNT(DISTINCT e.student_id) FILTER (WHERE e.status = 'active')::integer AS active_cnt,
          COUNT(DISTINCT e.student_id) FILTER (WHERE e.status = 'completed')::integer AS comp_cnt
        FROM public.courses c
        LEFT JOIN public.enrollments e ON e.course_id = c.id
        LEFT JOIN public.students s ON s.id = e.student_id
        WHERE (p_branch_id IS NULL OR s.branch_id IS NULL OR s.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR c.id = p_course_id)
        GROUP BY c.id, c.title
      ) x
      WHERE x.students_cnt > 0
    ), '[]'::jsonb),
    'batchOccupancy', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'batchCode', bo.batch_code,
        'batchName', bo.batch_name,
        'courseTitle', bo.course_title,
        'branchName', COALESCE(bo.branch_name, 'Main'),
        'status', bo.status,
        'activeEnrolled', bo.active_enrolled,
        'capacity', bo.capacity,
        'occupancyPct', bo.occupancy_pct
      ) ORDER BY bo.occupancy_pct DESC)
      FROM public.analytics_batch_occupancy_v bo
      WHERE (p_branch_id IS NULL OR bo.branch_id = p_branch_id)
        AND (p_course_id IS NULL OR bo.course_id = p_course_id)
      LIMIT 15
    ), '[]'::jsonb),
    'enrollmentTrends', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('date', t.d_str, 'enrollments', t.cnt) ORDER BY t.d_str)
      FROM (
        SELECT to_char(e.enrolled_on, 'YYYY-MM-DD') AS d_str, COUNT(*)::integer AS cnt
        FROM public.enrollments e
        JOIN public.students s ON s.id = e.student_id
        WHERE e.status <> 'cancelled'
          AND e.enrolled_on >= p_start AND e.enrolled_on <= p_end
          AND (p_branch_id IS NULL OR s.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR e.course_id = p_course_id)
        GROUP BY 1
      ) t
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_marketing_analytics_report(
  p_start TIMESTAMPTZ,
  p_end TIMESTAMPTZ,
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
  v_can_fin BOOLEAN := private.has_permission('finance.reports.view') OR private.has_permission('finance.invoices.view') OR private.has_permission('finance:read');
  v_spend NUMERIC := 0;
  v_leads BIGINT := 0;
  v_crm_admissions BIGINT := 0;
  v_platform_conv BIGINT := 0;
  v_rev NUMERIC := NULL;
BEGIN
  IF NOT (private.has_permission('analytics.marketing.view') OR private.has_permission('analytics.view')) THEN
    RAISE EXCEPTION 'Forbidden: missing analytics.marketing.view permission';
  END IF;

  SELECT
    COALESCE(SUM(c.spend_inr), 0),
    COALESCE(SUM(c.external_conversions), 0)
  INTO v_spend, v_platform_conv
  FROM public.campaigns c
  WHERE (p_branch_id IS NULL OR c.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR c.course_id = p_course_id)
    AND (p_campaign_id IS NULL OR c.id = p_campaign_id);

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE f.converted_student_id IS NOT NULL OR f.stage = 'enrolled')
  INTO v_leads, v_crm_admissions
  FROM public.analytics_lead_funnel_v f
  WHERE f.created_at >= p_start AND f.created_at <= p_end
    AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
    AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
    AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
    AND (p_source_id IS NULL OR f.effective_source_id = p_source_id);

  IF v_can_fin THEN
    SELECT COALESCE(SUM(i.paid_inr), 0)
    INTO v_rev
    FROM public.leads l
    JOIN public.invoices i ON i.student_id = l.converted_student_id AND i.status <> 'void'
    WHERE l.is_archived = false
      AND l.converted_student_id IS NOT NULL
      AND l.created_at >= p_start AND l.created_at <= p_end
      AND (p_branch_id IS NULL OR l.branch_id = p_branch_id)
      AND (p_course_id IS NULL OR l.interested_course_id = p_course_id)
      AND (p_campaign_id IS NULL OR COALESCE(l.initial_campaign_id, l.campaign_id) = p_campaign_id)
      AND (p_source_id IS NULL OR COALESCE(l.initial_source_id, l.source_id) = p_source_id);
  END IF;

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'totalSpendInr', v_spend,
      'leadsGenerated', v_leads,
      'crmConfirmedAdmissions', v_crm_admissions,
      'platformReportedConversions', v_platform_conv,
      'financeVerifiedRevenueInr', v_rev,
      'cplInr', CASE WHEN v_leads > 0 AND v_spend > 0 THEN ROUND(v_spend / v_leads, 2) ELSE NULL END,
      'cpaInr', CASE WHEN v_crm_admissions > 0 AND v_spend > 0 THEN ROUND(v_spend / v_crm_admissions, 2) ELSE NULL END,
      'conversionRatePct', CASE WHEN v_leads > 0 THEN ROUND((v_crm_admissions::numeric * 100.0) / v_leads, 2) ELSE 0 END,
      'roas', CASE WHEN v_spend > 0 AND v_rev IS NOT NULL AND v_rev > 0 THEN ROUND(v_rev / v_spend, 2) ELSE NULL END
    ),
    'byPlatform', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'platform', p_agg.plat,
        'campaigns', p_agg.camp_cnt,
        'spendInr', p_agg.spend,
        'impressions', p_agg.impr,
        'clicks', p_agg.clks,
        'platformReportedConversions', p_agg.ext_conv,
        'leads', p_agg.leads_cnt,
        'crmAdmissions', p_agg.enr_cnt,
        'cplInr', CASE WHEN p_agg.leads_cnt > 0 AND p_agg.spend > 0 THEN ROUND(p_agg.spend / p_agg.leads_cnt, 2) ELSE NULL END,
        'cpaInr', CASE WHEN p_agg.enr_cnt > 0 AND p_agg.spend > 0 THEN ROUND(p_agg.spend / p_agg.enr_cnt, 2) ELSE NULL END,
        'conversionRatePct', CASE WHEN p_agg.leads_cnt > 0 THEN ROUND((p_agg.enr_cnt::numeric * 100.0) / p_agg.leads_cnt, 2) ELSE 0 END
      ) ORDER BY p_agg.leads_cnt DESC, p_agg.spend DESC)
      FROM (
        SELECT
          COALESCE(camp.plat, ld.plat) AS plat,
          COALESCE(camp.camp_cnt, 0) AS camp_cnt,
          COALESCE(camp.spend, 0) AS spend,
          COALESCE(camp.impr, 0)::bigint AS impr,
          COALESCE(camp.clks, 0)::bigint AS clks,
          COALESCE(camp.ext_conv, 0)::bigint AS ext_conv,
          COALESCE(ld.leads_cnt, 0) AS leads_cnt,
          COALESCE(ld.enr_cnt, 0) AS enr_cnt
        FROM (
          SELECT
            COALESCE(c.platform, c.channel, 'manual') AS plat,
            COUNT(*)::integer AS camp_cnt,
            COALESCE(SUM(c.spend_inr), 0) AS spend,
            COALESCE(SUM(c.impressions), 0) AS impr,
            COALESCE(SUM(c.clicks), 0) AS clks,
            COALESCE(SUM(c.external_conversions), 0) AS ext_conv
          FROM public.campaigns c
          WHERE (p_branch_id IS NULL OR c.branch_id = p_branch_id)
            AND (p_course_id IS NULL OR c.course_id = p_course_id)
            AND (p_campaign_id IS NULL OR c.id = p_campaign_id)
          GROUP BY 1
        ) camp
        FULL OUTER JOIN (
          SELECT
            COALESCE(c2.platform, ls.platform, l.source, 'other') AS plat,
            COUNT(l.id)::integer AS leads_cnt,
            COUNT(l.id) FILTER (WHERE l.converted_student_id IS NOT NULL OR l.stage = 'enrolled')::integer AS enr_cnt
          FROM public.leads l
          LEFT JOIN public.lead_sources ls ON ls.id = COALESCE(l.initial_source_id, l.source_id)
          LEFT JOIN public.campaigns c2 ON c2.id = COALESCE(l.initial_campaign_id, l.campaign_id)
          WHERE l.is_archived = false
            AND l.created_at >= p_start AND l.created_at <= p_end
            AND (p_branch_id IS NULL OR l.branch_id = p_branch_id)
            AND (p_course_id IS NULL OR l.interested_course_id = p_course_id)
            AND (p_campaign_id IS NULL OR COALESCE(l.initial_campaign_id, l.campaign_id) = p_campaign_id)
            AND (p_source_id IS NULL OR COALESCE(l.initial_source_id, l.source_id) = p_source_id)
          GROUP BY 1
        ) ld ON ld.plat = camp.plat
      ) p_agg
    ), '[]'::jsonb),
    'campaigns', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'platform', p.platform,
        'metricSource', p.metric_source,
        'spendInr', p.spend_inr,
        'impressions', p.impressions,
        'clicks', p.clicks,
        'platformConversions', c.external_conversions,
        'leads', p.leads_generated,
        'crmAdmissions', p.admissions_count,
        'cplInr', CASE WHEN p.leads_generated > 0 AND p.spend_inr > 0 THEN p.cost_per_lead_inr ELSE NULL END,
        'cpaInr', CASE WHEN p.admissions_count > 0 AND p.spend_inr > 0 THEN p.cost_per_registration_inr ELSE NULL END,
        'conversionRatePct', p.conversion_rate_pct,
        'verifiedRevenueInr', CASE WHEN v_can_fin THEN p.verified_revenue_inr ELSE NULL END,
        'roas', CASE WHEN v_can_fin AND p.spend_inr > 0 AND p.verified_revenue_inr > 0 THEN ROUND(p.verified_revenue_inr / p.spend_inr, 2) ELSE NULL END
      ) ORDER BY p.spend_inr DESC, p.leads_generated DESC)
      FROM public.marketing_campaign_performance_v p
      JOIN public.campaigns c ON c.id = p.id
      WHERE (p_branch_id IS NULL OR p.branch_id = p_branch_id)
        AND (p_course_id IS NULL OR p.course_id = p_course_id)
        AND (p_campaign_id IS NULL OR p.id = p_campaign_id)
      LIMIT 30
    ), '[]'::jsonb),
    'attribution', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'initialSource', x.init_src,
        'initialCampaign', x.init_camp,
        'utmSource', x.utm_s,
        'utmMedium', x.utm_m,
        'utmCampaign', x.utm_c,
        'landingPage', x.lp,
        'referrer', x.ref,
        'leads', x.cnt,
        'crmAdmissions', x.enr
      ) ORDER BY x.cnt DESC)
      FROM (
        SELECT
          initial_source_name AS init_src,
          initial_campaign_name AS init_camp,
          COALESCE(utm_source, '—') AS utm_s,
          COALESCE(utm_medium, '—') AS utm_m,
          COALESCE(utm_campaign, '—') AS utm_c,
          COALESCE(landing_page, '—') AS lp,
          COALESCE(referrer, '—') AS ref,
          COUNT(*)::integer AS cnt,
          COUNT(*) FILTER (WHERE converted_student_id IS NOT NULL OR stage = 'enrolled')::integer AS enr
        FROM public.analytics_lead_funnel_v f
        WHERE f.created_at >= p_start AND f.created_at <= p_end
          AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
          AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
          AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
          AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
        GROUP BY 1,2,3,4,5,6,7
        LIMIT 25
      ) x
    ), '[]'::jsonb),
    'dailyTrend', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'date', dt.day_str,
        'spendInr', dt.spend_inr,
        'leads', dt.leads_cnt,
        'admissions', dt.adm_cnt
      ) ORDER BY dt.day_str)
      FROM (
        SELECT
          COALESCE(dm.d_str, ld.d_str) AS day_str,
          COALESCE(dm.spend_inr, 0) AS spend_inr,
          COALESCE(ld.leads_cnt, 0) AS leads_cnt,
          COALESCE(ld.adm_cnt, 0) AS adm_cnt
        FROM (
          SELECT to_char(m.metric_date, 'YYYY-MM-DD') AS d_str, SUM(m.spend_inr) AS spend_inr
          FROM public.marketing_campaign_daily_metrics m
          JOIN public.campaigns c ON c.id = m.campaign_id
          WHERE m.metric_date >= v_start_date AND m.metric_date <= v_end_date
            AND (p_branch_id IS NULL OR c.branch_id = p_branch_id)
            AND (p_course_id IS NULL OR c.course_id = p_course_id)
            AND (p_campaign_id IS NULL OR c.id = p_campaign_id)
          GROUP BY 1
        ) dm
        FULL OUTER JOIN (
          SELECT
            to_char((created_at AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS d_str,
            COUNT(*)::integer AS leads_cnt,
            COUNT(*) FILTER (WHERE converted_student_id IS NOT NULL OR stage = 'enrolled')::integer AS adm_cnt
          FROM public.analytics_lead_funnel_v f
          WHERE f.created_at >= p_start AND f.created_at <= p_end
            AND (p_branch_id IS NULL OR f.branch_id = p_branch_id)
            AND (p_course_id IS NULL OR f.interested_course_id = p_course_id)
            AND (p_campaign_id IS NULL OR f.effective_campaign_id = p_campaign_id)
            AND (p_source_id IS NULL OR f.effective_source_id = p_source_id)
          GROUP BY 1
        ) ld ON ld.d_str = dm.d_str
      ) dt
    ), '[]'::jsonb)
  );
END;
$$;
