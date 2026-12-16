# EndowIT OS — System Architecture

## Overview
EndowIT OS is a production-oriented **modular monolith** CRM + ERP platform built for **EndowIT Academy** (IT and Digital Marketing Training Academy, 10–30 internal employees).

- **Runtime**: Next.js App Router (TypeScript) deployed on Vercel
- **Database & Auth**: Supabase PostgreSQL 17 with Row Level Security (RLS), Supabase Auth, and Supabase Storage
- **UI**: Tailwind CSS v4 + shadcn/ui component primitives (light enterprise SaaS theme)
- **Validation**: Zod (shared client + server validation) and React Hook Form
- **Automation**: n8n webhook integrations (outbound event dispatch + HMAC-verified inbound webhook intake)
- **Locale Defaults**: `Asia/Kolkata` (IST) display timezone and `INR (₹)` currency formatting (`NUMERIC(12,2)` in DB)

## Directory Boundaries

| Layer | Directory | Responsibility |
| :--- | :--- | :--- |
| **Routing & Pages** | `app/` | Route groups `(auth)` and `(dashboard)`, API route handlers (`app/api/`) |
| **Domain Modules** | `modules/` | Server Actions, DB queries, business rules, and module-level Zod schemas |
| **Infrastructure** | `lib/` | Supabase clients, RBAC checks, audit logger, IST/INR formatters, CSV/XLSX exporter |
| **UI Components** | `components/` | Reusable `ui/` primitives, `shared/` enterprise components, and module views |
| **Database** | `supabase/` | Sequential SQL migrations (`migrations/`), system seed (`seed.sql`), and config |

## Security Principles
1. **Zero Secret Leakage**: `SUPABASE_SERVICE_ROLE_KEY` and `N8N_WEBHOOK_SECRET` are strictly server-only (`import 'server-only'`).
2. **Server-Side Auth Verification**: Every Server Component, Server Action, and API route calls `supabase.auth.getUser()` rather than trusting client headers or `user_metadata`.
3. **Defense-in-Depth Authorization**: Both Next.js server permissions (`requirePermission()`) and PostgreSQL RLS policies (`private.has_permission()`) enforce RBAC independently.
4. **Immutable Audit Trail**: All mutating business actions write structured old/new snapshots to `public.audit_logs`.
