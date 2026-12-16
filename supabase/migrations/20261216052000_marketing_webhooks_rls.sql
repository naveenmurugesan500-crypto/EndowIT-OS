-- Migration 0021: Extend webhook_subscriptions & automation_logs RLS for Marketing Automation roles

CREATE POLICY "webhook_subscriptions_mkt_select" ON public.webhook_subscriptions
  FOR SELECT TO authenticated
  USING (
    private.has_permission('marketing.webhooks.view')
    OR private.has_permission('marketing.integrations.view')
  );

CREATE POLICY "webhook_subscriptions_mkt_manage" ON public.webhook_subscriptions
  FOR ALL TO authenticated
  USING (
    private.has_permission('marketing.webhooks.manage')
    OR private.has_permission('marketing.integrations.manage')
  )
  WITH CHECK (
    private.has_permission('marketing.webhooks.manage')
    OR private.has_permission('marketing.integrations.manage')
  );

CREATE POLICY "automation_logs_mkt_select" ON public.automation_logs
  FOR SELECT TO authenticated
  USING (
    private.has_permission('marketing.webhooks.view')
    OR private.has_permission('marketing.integrations.view')
    OR private.has_permission('marketing.automation.view')
    OR private.has_permission('marketing.dashboard.view')
  );

CREATE POLICY "automation_logs_mkt_write" ON public.automation_logs
  FOR ALL TO authenticated
  USING (
    private.has_permission('marketing.webhooks.manage')
    OR private.has_permission('marketing.integrations.manage')
    OR private.has_permission('marketing.automation.execute')
    OR private.has_permission('crm.leads.edit')
    OR private.has_permission('crm.leads.create')
  )
  WITH CHECK (
    private.has_permission('marketing.webhooks.manage')
    OR private.has_permission('marketing.integrations.manage')
    OR private.has_permission('marketing.automation.execute')
    OR private.has_permission('crm.leads.edit')
    OR private.has_permission('crm.leads.create')
  );
