# EndowIT OS — n8n Integration Guide

## Outbound Events
When `webhook_subscriptions` has an active subscription for an event, the server dispatches a signed JSON POST request (`X-EndowIT-Signature`, `X-EndowIT-Event`) and records the response in `automation_logs`:
- `lead.created`
- `lead.stage_changed`
- `lead.converted_to_student`
- `follow_up.due`
- `payment.recorded`
- `leave.status_changed`
- `placement.offer_received`

## Inbound Webhook Endpoint
`POST /api/webhooks/n8n`
- Authenticated via HMAC-SHA256 signature (`X-EndowIT-Signature`) using `N8N_WEBHOOK_SECRET`.
- Validates payload via Zod before inserting leads (e.g., from Meta Lead Ads, Google Forms, or WhatsApp Cloud API).
- Logs every inbound attempt to `automation_logs`.
