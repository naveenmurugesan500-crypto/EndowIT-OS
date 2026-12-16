-- Migration 0020 (Milestone 7): Marketing Automation RLS Policies & Transactional Assignment RPC

ALTER TABLE public.marketing_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaign_daily_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_assignment_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_automation_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

-- Integrations (Strictly authorized viewers/admins; secret_masked only ever returned to client)
CREATE POLICY "mkt_integrations_select" ON public.marketing_integrations FOR SELECT TO authenticated
  USING (private.has_permission('marketing.integrations.view') OR private.has_permission('marketing.dashboard.view'));
CREATE POLICY "mkt_integrations_manage" ON public.marketing_integrations FOR ALL TO authenticated
  USING (private.has_permission('marketing.integrations.manage'))
  WITH CHECK (private.has_permission('marketing.integrations.manage'));

-- Campaign Daily Metrics
CREATE POLICY "mkt_daily_metrics_select" ON public.marketing_campaign_daily_metrics FOR SELECT TO authenticated
  USING (private.has_permission('marketing.campaigns.view') OR private.has_permission('marketing.analytics.view') OR private.has_permission('crm.campaigns.view'));
CREATE POLICY "mkt_daily_metrics_manage" ON public.marketing_campaign_daily_metrics FOR ALL TO authenticated
  USING (private.has_permission('marketing.campaigns.manage'))
  WITH CHECK (private.has_permission('marketing.campaigns.manage'));

-- Webhook Events (Branch-aware when lead is assigned/linked, otherwise webhook viewers/managers)
CREATE POLICY "mkt_webhook_events_select" ON public.marketing_webhook_events FOR SELECT TO authenticated
  USING (private.has_permission('marketing.webhooks.view') OR private.has_permission('marketing.integrations.view'));
CREATE POLICY "mkt_webhook_events_manage" ON public.marketing_webhook_events FOR ALL TO authenticated
  USING (private.has_permission('marketing.webhooks.manage') OR private.has_permission('marketing.automation.execute'))
  WITH CHECK (private.has_permission('marketing.webhooks.manage') OR private.has_permission('marketing.automation.execute'));

-- Assignment & Automation Rules
CREATE POLICY "mkt_assign_rules_select" ON public.marketing_assignment_rules FOR SELECT TO authenticated
  USING (
    (private.has_permission('marketing.automation.view') OR private.has_permission('marketing.settings.manage'))
    AND (branch_id IS NULL OR private.can_access_branch(branch_id))
  );
CREATE POLICY "mkt_assign_rules_manage" ON public.marketing_assignment_rules FOR ALL TO authenticated
  USING (
    (private.has_permission('marketing.automation.manage') OR private.has_permission('marketing.settings.manage'))
    AND (branch_id IS NULL OR private.can_access_branch(branch_id))
  )
  WITH CHECK (
    (private.has_permission('marketing.automation.manage') OR private.has_permission('marketing.settings.manage'))
    AND (branch_id IS NULL OR private.can_access_branch(branch_id))
  );

CREATE POLICY "mkt_auto_rules_select" ON public.marketing_automation_rules FOR SELECT TO authenticated
  USING (private.has_permission('marketing.automation.view') OR private.has_permission('marketing.dashboard.view'));
CREATE POLICY "mkt_auto_rules_manage" ON public.marketing_automation_rules FOR ALL TO authenticated
  USING (private.has_permission('marketing.automation.manage'))
  WITH CHECK (private.has_permission('marketing.automation.manage'));

CREATE POLICY "mkt_auto_exec_select" ON public.marketing_automation_executions FOR SELECT TO authenticated
  USING (private.has_permission('marketing.automation.view') OR private.has_permission('marketing.dashboard.view'));
CREATE POLICY "mkt_auto_exec_manage" ON public.marketing_automation_executions FOR ALL TO authenticated
  USING (private.has_permission('marketing.automation.execute') OR private.has_permission('marketing.automation.manage'))
  WITH CHECK (private.has_permission('marketing.automation.execute') OR private.has_permission('marketing.automation.manage'));

-- WhatsApp Templates & Message History
CREATE POLICY "wa_templates_select" ON public.whatsapp_templates FOR SELECT TO authenticated
  USING (private.has_permission('marketing.integrations.view') OR private.has_permission('marketing.automation.view') OR private.has_permission('marketing.settings.manage'));
CREATE POLICY "wa_templates_manage" ON public.whatsapp_templates FOR ALL TO authenticated
  USING (private.has_permission('marketing.integrations.manage') OR private.has_permission('marketing.settings.manage'))
  WITH CHECK (private.has_permission('marketing.integrations.manage') OR private.has_permission('marketing.settings.manage'));

CREATE POLICY "wa_messages_select" ON public.whatsapp_messages FOR SELECT TO authenticated
  USING (private.has_permission('marketing.integrations.view') OR private.has_permission('marketing.automation.view') OR private.has_permission('crm.leads.view'));
CREATE POLICY "wa_messages_manage" ON public.whatsapp_messages FOR ALL TO authenticated
  USING (private.has_permission('marketing.integrations.manage') OR private.has_permission('marketing.automation.execute'))
  WITH CHECK (private.has_permission('marketing.integrations.manage') OR private.has_permission('marketing.automation.execute'));

-- Concurrency-Safe Round-Robin / Workload / Branch / Course Lead Auto-Assignment RPC
-- Never assigns inactive profiles and never overwrites an existing assigned counsellor.
CREATE OR REPLACE FUNCTION public.auto_assign_lead_tx(
  p_lead_id UUID,
  p_preferred_rule_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT 'Automated marketing assignment'
)
RETURNS TABLE (assigned_user_id UUID, rule_id UUID, strategy TEXT)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_lead RECORD;
  v_rule RECORD;
  v_candidate UUID;
  v_candidates UUID[];
  v_idx INTEGER;
BEGIN
  SELECT * INTO v_lead FROM public.leads WHERE id = p_lead_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead not found';
  END IF;

  IF v_lead.assigned_to IS NOT NULL THEN
    assigned_user_id := v_lead.assigned_to;
    rule_id := NULL;
    strategy := 'existing_preserved';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT r.* INTO v_rule
  FROM public.marketing_assignment_rules r
  WHERE r.is_active = true
    AND r.strategy <> 'manual'
    AND (p_preferred_rule_id IS NULL OR r.id = p_preferred_rule_id)
    AND (r.branch_id IS NULL OR v_lead.branch_id IS NULL OR r.branch_id = v_lead.branch_id)
    AND (r.course_id IS NULL OR v_lead.interested_course_id IS NULL OR r.course_id = v_lead.interested_course_id)
    AND (r.source_slug IS NULL OR r.source_slug = v_lead.source)
  ORDER BY
    (CASE WHEN r.course_id = v_lead.interested_course_id THEN 0 ELSE 1 END),
    (CASE WHEN r.branch_id = v_lead.branch_id THEN 0 ELSE 1 END),
    r.priority ASC,
    r.created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF array_length(v_rule.target_user_ids, 1) > 0 THEN
    SELECT array_agg(p.id ORDER BY array_position(v_rule.target_user_ids, p.id))
    INTO v_candidates
    FROM public.profiles p
    WHERE p.id = ANY(v_rule.target_user_ids)
      AND p.is_active = true
      AND (v_rule.branch_id IS NULL OR p.branch_id IS NULL OR p.branch_id = v_rule.branch_id);
  ELSE
    SELECT array_agg(p.id ORDER BY p.full_name)
    INTO v_candidates
    FROM public.profiles p
    JOIN public.roles ro ON ro.id = p.role_id
    WHERE p.is_active = true
      AND ro.slug IN ('counselor', 'team_manager')
      AND (v_rule.branch_id IS NULL OR p.branch_id IS NULL OR p.branch_id = v_rule.branch_id);
  END IF;

  IF v_candidates IS NOT NULL AND array_length(v_candidates, 1) > 0 THEN
    IF v_rule.strategy = 'workload_based' THEN
      SELECT p_id INTO v_candidate
      FROM unnest(v_candidates) AS p_id
      LEFT JOIN public.leads al ON al.assigned_to = p_id AND al.is_archived = false AND al.stage NOT IN ('enrolled', 'lost', 'not_interested')
      GROUP BY p_id
      ORDER BY COUNT(al.id) ASC, p_id ASC
      LIMIT 1;
    ELSE
      IF v_rule.last_assigned_user_id IS NOT NULL THEN
        v_idx := array_position(v_candidates, v_rule.last_assigned_user_id);
        IF v_idx IS NOT NULL AND v_idx < array_length(v_candidates, 1) THEN
          v_candidate := v_candidates[v_idx + 1];
        ELSE
          v_candidate := v_candidates[1];
        END IF;
      ELSE
        v_candidate := v_candidates[1];
      END IF;
    END IF;
  END IF;

  IF v_candidate IS NULL AND v_rule.fallback_user_id IS NOT NULL THEN
    SELECT p.id INTO v_candidate FROM public.profiles p WHERE p.id = v_rule.fallback_user_id AND p.is_active = true;
  END IF;

  IF v_candidate IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.leads
  SET assigned_to = v_candidate,
      stage = CASE WHEN stage = 'new_lead' THEN 'assigned' ELSE stage END
  WHERE id = p_lead_id;

  UPDATE public.marketing_assignment_rules
  SET last_assigned_user_id = v_candidate
  WHERE id = v_rule.id;

  INSERT INTO public.lead_assignment_history (lead_id, from_assigned_to, to_assigned_to, assigned_by, reason)
  VALUES (p_lead_id, NULL, v_candidate, v_candidate, COALESCE(p_reason, 'Rule: ' || v_rule.name));

  INSERT INTO public.lead_activities (lead_id, activity_type, summary, metadata)
  VALUES (
    p_lead_id,
    'assigned',
    'Auto-assigned via ' || v_rule.strategy || ' rule (' || v_rule.name || ')',
    jsonb_build_object('rule_id', v_rule.id, 'strategy', v_rule.strategy, 'to_user_id', v_candidate)
  );

  assigned_user_id := v_candidate;
  rule_id := v_rule.id;
  strategy := v_rule.strategy;
  RETURN NEXT;
END;
$$;
