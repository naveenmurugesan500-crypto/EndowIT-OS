-- Migration 0008 (Milestone 2 Verification Fixes):
-- 1. Align normalize_indian_phone with TS (7-15 digit bounds for fallback)
-- 2. Add atomic student_code_seq + generate_student_code()
-- 3. Add SECURITY INVOKER get_crm_analytics_summary() so analytics never truncate at PostgREST 1,000-row max_rows

CREATE OR REPLACE FUNCTION public.normalize_indian_phone(raw_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  digits TEXT;
BEGIN
  IF raw_phone IS NULL THEN
    RETURN NULL;
  END IF;

  digits := regexp_replace(raw_phone, '[^0-9]', '', 'g');

  IF length(digits) = 12 AND left(digits, 2) = '91' AND substr(digits, 3, 1) IN ('6', '7', '8', '9') THEN
    RETURN '+91' || substr(digits, 3, 10);
  ELSIF length(digits) = 11 AND left(digits, 1) = '0' AND substr(digits, 2, 1) IN ('6', '7', '8', '9') THEN
    RETURN '+91' || substr(digits, 2, 10);
  ELSIF length(digits) = 10 AND left(digits, 1) IN ('6', '7', '8', '9') THEN
    RETURN '+91' || digits;
  ELSIF length(digits) BETWEEN 7 AND 15 THEN
    RETURN '+' || digits;
  END IF;

  RETURN NULL;
END;
$$;

CREATE SEQUENCE IF NOT EXISTS public.student_code_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_student_code()
RETURNS TEXT
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT 'STU-' || to_char(timezone('Asia/Kolkata', now()), 'YYYY') || '-' ||
         lpad(nextval('public.student_code_seq')::text, 4, '0');
$$;

-- Exact DB-level CRM KPI & breakdown aggregation (respects caller's RLS via SECURITY INVOKER)
CREATE OR REPLACE FUNCTION public.get_crm_analytics_summary()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_today_start TIMESTAMPTZ;
  v_today_end TIMESTAMPTZ;
  v_today_ist DATE;
  v_result JSONB;
BEGIN
  v_today_ist := (timezone('Asia/Kolkata', now()))::date;
  v_today_start := (v_today_ist::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_today_end := ((v_today_ist + 1)::timestamp AT TIME ZONE 'Asia/Kolkata') - interval '1 millisecond';

  WITH active_leads AS (
    SELECT
      l.id,
      l.stage,
      l.source,
      l.expected_value_inr,
      l.interested_course_id,
      l.assigned_to,
      (timezone('Asia/Kolkata', l.created_at))::date AS created_ist_date
    FROM public.leads l
    WHERE l.is_archived = false
  ),
  pending_fu AS (
    SELECT f.id, f.assigned_to, f.scheduled_at
    FROM public.follow_ups f
    WHERE f.status = 'pending'
  ),
  kpis AS (
    SELECT
      COUNT(*)::int AS total_leads,
      COUNT(*) FILTER (WHERE stage = 'new_lead')::int AS new_leads,
      COUNT(*) FILTER (WHERE stage = 'interested')::int AS interested_leads,
      COUNT(*) FILTER (WHERE stage = 'enrolled')::int AS enrolled_students,
      COUNT(*) FILTER (WHERE stage = 'lost')::int AS lost_leads,
      (SELECT COUNT(*)::int FROM pending_fu WHERE scheduled_at BETWEEN v_today_start AND v_today_end) AS todays_followups,
      (SELECT COUNT(*)::int FROM pending_fu WHERE scheduled_at < now()) AS overdue_followups
    FROM active_leads
  ),
  sources AS (
    SELECT
      source,
      COUNT(*)::int AS count,
      COUNT(*) FILTER (WHERE stage = 'enrolled')::int AS enrolled
    FROM active_leads
    GROUP BY source
    ORDER BY count DESC
  ),
  courses AS (
    SELECT
      COALESCE(c.title, 'Unassigned Course') AS course,
      COUNT(*)::int AS count,
      COALESCE(SUM(al.expected_value_inr), 0)::numeric(14, 2) AS expected_value_inr
    FROM active_leads al
    LEFT JOIN public.courses c ON c.id = al.interested_course_id
    GROUP BY COALESCE(c.title, 'Unassigned Course')
    ORDER BY count DESC
  ),
  counsellors AS (
    SELECT
      COALESCE(p.full_name, 'Unassigned') AS counsellor,
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE al.stage = 'interested')::int AS interested,
      COUNT(*) FILTER (WHERE al.stage = 'enrolled')::int AS enrolled,
      COUNT(*) FILTER (WHERE al.stage = 'lost')::int AS lost,
      COALESCE((
        SELECT COUNT(*)::int FROM pending_fu pf WHERE pf.assigned_to = al.assigned_to
      ), 0) AS pending_followups
    FROM active_leads al
    LEFT JOIN public.profiles p ON p.id = al.assigned_to
    GROUP BY al.assigned_to, COALESCE(p.full_name, 'Unassigned')
    ORDER BY total DESC
  ),
  stages AS (
    SELECT
      stage,
      COUNT(*)::int AS count,
      COALESCE(SUM(expected_value_inr), 0)::numeric(14, 2) AS expected_value_inr
    FROM active_leads
    GROUP BY stage
  ),
  days AS (
    SELECT d::date AS day_ist
    FROM generate_series(v_today_ist - 13, v_today_ist, interval '1 day') AS d
  ),
  trends AS (
    SELECT
      to_char(days.day_ist, 'YYYY-MM-DD') AS date_ist,
      COUNT(al.id)::int AS count
    FROM days
    LEFT JOIN active_leads al ON al.created_ist_date = days.day_ist
    GROUP BY days.day_ist
    ORDER BY days.day_ist ASC
  )
  SELECT jsonb_build_object(
    'kpis', (SELECT to_jsonb(kpis) FROM kpis),
    'sources', COALESCE((SELECT jsonb_agg(to_jsonb(sources)) FROM sources), '[]'::jsonb),
    'courses', COALESCE((SELECT jsonb_agg(to_jsonb(courses)) FROM courses), '[]'::jsonb),
    'counsellors', COALESCE((SELECT jsonb_agg(to_jsonb(counsellors)) FROM counsellors), '[]'::jsonb),
    'stages', COALESCE((SELECT jsonb_agg(to_jsonb(stages)) FROM stages), '[]'::jsonb),
    'trends', COALESCE((SELECT jsonb_agg(to_jsonb(trends)) FROM trends), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;
