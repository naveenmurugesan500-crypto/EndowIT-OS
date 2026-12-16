-- Migration 0017 (Asset & Equipment Management): Finance Asset COA, Categories, Assets Extensions,
-- Assignments, Transfer History, Maintenance, Private Documents, Activity Logs & RBAC Permissions

-- 1. Finance Sub-Accounts & Journal/Bank Source Types (Optional Asset Accounting Integration)
INSERT INTO public.chart_of_accounts (code, name, account_type, sub_type, normal_balance, is_group, is_system, description) VALUES
  ('1500', 'Fixed Assets & IT Equipment', 'asset', 'fixed_asset', 'debit', false, true, 'Academy computers, projectors, classroom & office equipment'),
  ('5610', 'Equipment Repairs & Maintenance', 'expense', 'operating_expense', 'debit', false, true, 'Preventive servicing and repairs for academy assets')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.journal_entries DROP CONSTRAINT IF EXISTS journal_entries_source_type_check;
ALTER TABLE public.journal_entries ADD CONSTRAINT journal_entries_source_type_check CHECK (
  source_type IN (
    'manual', 'opening_balance', 'invoice', 'payment', 'credit_note', 'refund',
    'expense', 'vendor_bill', 'vendor_payment', 'transfer', 'reversal',
    'payroll_accrual', 'payroll_payment', 'payroll_reversal', 'reimbursement', 'salary_advance',
    'asset_purchase', 'asset_maintenance'
  )
);

ALTER TABLE public.bank_transactions DROP CONSTRAINT IF EXISTS bank_transactions_tx_type_check;
ALTER TABLE public.bank_transactions ADD CONSTRAINT bank_transactions_tx_type_check CHECK (
  tx_type IN (
    'receipt', 'refund', 'expense', 'vendor_payment', 'transfer_in', 'transfer_out',
    'opening', 'adjustment', 'payroll_payment', 'reimbursement', 'salary_advance',
    'asset_purchase', 'asset_maintenance'
  )
);

-- 2. Unique Asset Code Sequence (AST-YYYY-XXXX in IST)
CREATE SEQUENCE IF NOT EXISTS public.asset_code_seq START 1;

-- 3. Asset Categories Table + 9 Standard Seeded Categories
CREATE TABLE public.asset_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_individual_tracked BOOLEAN NOT NULL DEFAULT true,
  default_warranty_months INTEGER NOT NULL DEFAULT 12 CHECK (default_warranty_months >= 0 AND default_warranty_months <= 120),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_asset_categories_updated_at
  BEFORE UPDATE ON public.asset_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.asset_categories (code, name, description, is_individual_tracked, default_warranty_months) VALUES
  ('laptop', 'Laptop', 'Trainer and staff portable laptops', true, 36),
  ('desktop', 'Desktop', 'Lab workstations and desktop systems', true, 36),
  ('monitor', 'Monitor', 'External displays and classroom monitors', true, 36),
  ('projector', 'Projector', 'Classroom projectors and smart display units', true, 24),
  ('printer', 'Printer', 'Office laser and multifunction printers', true, 12),
  ('networking', 'Networking Equipment', 'Routers, switches, firewalls, and access points', true, 24),
  ('classroom', 'Classroom Equipment', 'Whiteboards, audio systems, and podiums', false, 12),
  ('furniture', 'Furniture', 'Desks, chairs, storage cabinets, and tables', false, 24),
  ('other', 'Other', 'Miscellaneous academy equipment', true, 12)
ON CONFLICT (code) DO NOTHING;

-- 4. Forward-Only Extension of Existing public.assets Register
ALTER TABLE public.assets
  DROP CONSTRAINT IF EXISTS assets_category_check,
  DROP CONSTRAINT IF EXISTS assets_status_check;

ALTER TABLE public.assets
  ALTER COLUMN asset_tag SET DEFAULT public.generate_finance_doc_number('AST', 'public.asset_code_seq');

ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS asset_code TEXT UNIQUE DEFAULT public.generate_finance_doc_number('AST', 'public.asset_code_seq'),
  ADD COLUMN IF NOT EXISTS asset_name TEXT,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.asset_categories(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS brand TEXT,
  ADD COLUMN IF NOT EXISTS model TEXT,
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vendor_name TEXT,
  ADD COLUMN IF NOT EXISTS warranty_start_date DATE,
  ADD COLUMN IF NOT EXISTS warranty_end_date DATE,
  ADD COLUMN IF NOT EXISTS warranty_provider TEXT,
  ADD COLUMN IF NOT EXISTS warranty_reference_no TEXT,
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS current_assigned_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS purchase_journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS finance_already_recorded BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.assets
  ADD CONSTRAINT assets_status_check CHECK (status IN ('available', 'assigned', 'allocated', 'maintenance', 'retired', 'disposed'));

CREATE INDEX IF NOT EXISTS idx_assets_branch_status ON public.assets(branch_id, status, is_archived);
CREATE INDEX IF NOT EXISTS idx_assets_category_id ON public.assets(category_id);
CREATE INDEX IF NOT EXISTS idx_assets_department_id ON public.assets(department_id);
CREATE INDEX IF NOT EXISTS idx_assets_warranty_end ON public.assets(warranty_end_date) WHERE warranty_end_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_assets_assigned_emp ON public.assets(current_assigned_employee_id) WHERE current_assigned_employee_id IS NOT NULL;

-- 5. Asset Assignments (Strict Single Active Assignment Constraint)
CREATE TABLE public.asset_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  assigned_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  expected_return_date DATE,
  returned_date DATE,
  issued_condition TEXT NOT NULL DEFAULT 'good' CHECK (issued_condition IN ('new', 'good', 'fair', 'needs_repair')),
  accessories_issued TEXT,
  employee_acknowledged BOOLEAN NOT NULL DEFAULT false,
  acknowledged_at TIMESTAMPTZ,
  returned_condition TEXT CHECK (returned_condition IS NULL OR returned_condition IN ('new', 'good', 'fair', 'needs_repair', 'retired')),
  return_remarks TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'returned', 'transferred')),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  returned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (expected_return_date IS NULL OR expected_return_date >= assigned_date),
  CHECK (returned_date IS NULL OR returned_date >= assigned_date)
);

CREATE UNIQUE INDEX uq_asset_assignments_one_active
  ON public.asset_assignments(asset_id)
  WHERE status = 'active';

CREATE INDEX idx_asset_assignments_emp_status ON public.asset_assignments(employee_id, status);
CREATE INDEX idx_asset_assignments_branch ON public.asset_assignments(branch_id, assigned_date DESC);

CREATE TRIGGER trg_asset_assignments_updated_at
  BEFORE UPDATE ON public.asset_assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Asset Transfer History
CREATE TABLE public.asset_transfer_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  transfer_type TEXT NOT NULL CHECK (transfer_type IN ('employee_to_employee', 'department', 'branch', 'location')),
  transfer_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  from_branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  to_branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  from_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  to_department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  from_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  to_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  from_location TEXT,
  to_location TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'cancelled')),
  remarks TEXT,
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_asset_transfers_asset ON public.asset_transfer_history(asset_id, created_at DESC);
CREATE INDEX idx_asset_transfers_status ON public.asset_transfer_history(status, transfer_date DESC);

CREATE TRIGGER trg_asset_transfers_updated_at
  BEFORE UPDATE ON public.asset_transfer_history
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Asset Maintenance & Repair Records
CREATE TABLE public.asset_maintenance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  maintenance_category TEXT NOT NULL CHECK (maintenance_category IN ('preventive', 'repair', 'hardware_upgrade', 'warranty_claim', 'calibration', 'other')),
  service_provider TEXT NOT NULL,
  problem_description TEXT NOT NULL,
  scheduled_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  service_date DATE,
  next_service_date DATE,
  repair_cost_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (repair_cost_inr >= 0),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
  completion_notes TEXT,
  journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  finance_already_recorded BOOLEAN NOT NULL DEFAULT false,
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_asset_maintenance_asset ON public.asset_maintenance(asset_id, scheduled_date DESC);
CREATE INDEX idx_asset_maintenance_branch_status ON public.asset_maintenance(branch_id, status);

CREATE TRIGGER trg_asset_maintenance_updated_at
  BEFORE UPDATE ON public.asset_maintenance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Private Asset Documents (Images, Purchase Invoices, Warranty Cards, Service Bills)
CREATE TABLE public.asset_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  maintenance_id UUID REFERENCES public.asset_maintenance(id) ON DELETE SET NULL,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('asset_image', 'purchase_invoice', 'warranty_card', 'maintenance_invoice', 'handover_form', 'other')),
  title TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_asset_documents_asset ON public.asset_documents(asset_id, created_at DESC);

-- 9. Asset Lifecycle Activity Logs
CREATE TABLE public.asset_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  activity_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_asset_activity_logs_asset ON public.asset_activity_logs(asset_id, created_at DESC);

-- 10. Private Storage Bucket for Asset Documents & Photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'asset-documents',
  'asset-documents',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 11. 14 Granular Asset Management RBAC Permissions (Synchronized with matrix.ts)
INSERT INTO public.permissions (module, action, code, description) VALUES
  ('assets', 'dashboard.view', 'assets.dashboard.view', 'View asset & equipment overview dashboard'),
  ('assets', 'register.view', 'assets.register.view', 'View academy asset register and details'),
  ('assets', 'register.create', 'assets.register.create', 'Register new assets and attach documents'),
  ('assets', 'register.edit', 'assets.register.edit', 'Edit asset details, serials, and warranty info'),
  ('assets', 'register.archive', 'assets.register.archive', 'Retire or archive academy assets'),
  ('assets', 'assignments.view', 'assets.assignments.view', 'View staff asset assignment history'),
  ('assets', 'assignments.manage', 'assets.assignments.manage', 'Assign and return assets to employees'),
  ('assets', 'transfers.view', 'assets.transfers.view', 'View asset transfer history across staff, departments, and branches'),
  ('assets', 'transfers.manage', 'assets.transfers.manage', 'Request and confirm asset transfers'),
  ('assets', 'maintenance.view', 'assets.maintenance.view', 'View equipment maintenance and repair logs'),
  ('assets', 'maintenance.manage', 'assets.maintenance.manage', 'Schedule, update, and complete asset maintenance'),
  ('assets', 'warranty.view', 'assets.warranty.view', 'View warranty expiries and alerts'),
  ('assets', 'reports.view', 'assets.reports.view', 'View and export asset analytics and valuation reports'),
  ('assets', 'settings.manage', 'assets.settings.manage', 'Configure asset categories and tracking settings')
ON CONFLICT (code) DO NOTHING;

-- Grants: super_admin & admin (all 14 permissions)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code LIKE 'assets.%'
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;

-- Grants: team_manager (full branch-scoped asset operations except archive & category settings)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'assets.dashboard.view',
  'assets.register.view', 'assets.register.create', 'assets.register.edit',
  'assets.assignments.view', 'assets.assignments.manage',
  'assets.transfers.view', 'assets.transfers.manage',
  'assets.maintenance.view', 'assets.maintenance.manage',
  'assets.warranty.view', 'assets.reports.view'
)
WHERE r.slug = 'team_manager'
ON CONFLICT DO NOTHING;

-- Grants: accountant (read-only asset, maintenance, warranty & reports; GL posting via finance.journals.post)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'assets.dashboard.view', 'assets.register.view', 'assets.assignments.view',
  'assets.transfers.view', 'assets.maintenance.view', 'assets.warranty.view', 'assets.reports.view'
)
WHERE r.slug = 'accountant'
ON CONFLICT DO NOTHING;

-- Grants: hr_manager (view register, assignments & transfers for onboarding/exit clearance)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'assets.dashboard.view', 'assets.register.view', 'assets.assignments.view', 'assets.transfers.view'
)
WHERE r.slug = 'hr_manager'
ON CONFLICT DO NOTHING;

-- Grants: counselor, trainer, placement_officer (view own assigned assets only via assignments view + RLS)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN ('assets.assignments.view')
WHERE r.slug IN ('counselor', 'trainer', 'placement_officer')
ON CONFLICT DO NOTHING;
