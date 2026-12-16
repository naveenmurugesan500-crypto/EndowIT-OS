# EndowIT OS — Database Schema & Migration Guide

## Conventions
- **Primary Keys**: `UUID` generated via `gen_random_uuid()`.
- **Timestamps**: Stored as `TIMESTAMPTZ` in UTC (`timezone('utc', now())`), displayed in `Asia/Kolkata`.
- **Calendar Dates**: Stored as `DATE` (e.g., `session_date`, `due_date`, `joining_date`).
- **Currency**: Stored in Indian Rupees as `NUMERIC(12, 2)` (`*_inr` suffix) — never floating-point types.
- **Row Level Security**: Enabled on every table in `public`. Authorization helpers live in the non-exposed `private` schema.

## Migration Order
1. `20261215143000_core_rbac_audit.sql` — `private` helpers, `roles`, `permissions`, `role_permissions`, `profiles`, `audit_logs`
2. `20261215143100_crm.sql` — `campaigns`, `leads`, `follow_ups`
3. `20261215143200_academics.sql` — `courses`, `batches`, `students`, `enrollments`, `student_attendance`, plus lead-to-course/student FKs
4. `20261215143300_finance.sql` — `invoices`, `payments`, `expenses`
5. `20261215143400_hr_payroll.sql` — `employees`, `staff_attendance`, `leave_requests`, `payroll_runs`
6. `20261215143500_inventory_placement_automation.sql` — `assets`, `asset_allocations`, `companies`, `job_drives`, `placement_applications`, `webhook_subscriptions`, `automation_logs`
7. `supabase/seed.sql` — Idempotent system roles and permissions (no fake user or business records)

## Destructive Change Policy
Never alter or drop columns/tables in production without explicit approval and a forward-only additive migration plan.
