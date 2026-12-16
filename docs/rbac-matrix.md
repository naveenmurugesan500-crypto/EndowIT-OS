# EndowIT OS — RBAC Permission Matrix

## System Roles
| Role Slug | Display Name | Primary Scope |
| :--- | :--- | :--- |
| `super_admin` | Super Admin | Full access across all 16 modules, role management, automation, and audit logs |
| `admin` | Academy Admin | Full operational control except altering system role definitions |
| `counselor` | Academic Counselor | Assigned CRM leads, follow-ups, campaigns, student onboarding |
| `trainer` | Trainer / Faculty | Assigned batches, student rosters, and daily batch attendance |
| `accountant` | Accountant | Invoices, fee payments, expenses, payroll view, financial exports |
| `hr_manager` | HR Manager | Employee directory, staff attendance, leave approvals, monthly payroll |
| `placement_officer` | Placement Officer | Hiring partners, job drives, candidate applications & offers |
| `viewer` | Read-Only Viewer | Dashboard overview and course/batch catalog read access |

## Enforcement Layers
1. **PostgreSQL RLS**: `private.has_permission('module:action')` evaluates the authenticated user's active `profiles` row joined to `roles` and `role_permissions`.
2. **Next.js Server Actions / API Routes**: `requirePermission('module:action')` validates session + permission before executing queries or mutations.
3. **UI Navigation & Controls**: `hasPermission()` hides unauthorized sidebar links and action buttons while server enforcement prevents direct URL or API bypass.
