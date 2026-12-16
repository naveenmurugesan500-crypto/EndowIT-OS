-- System Seed: Roles & Granular Permissions (No fake business/user data)

INSERT INTO public.roles (slug, name, description, is_system) VALUES
  ('super_admin', 'Super Admin', 'Full system ownership across all modules, settings, and audit logs', true),
  ('admin', 'Academy Admin', 'Operational administrator across CRM, academics, finance, inventory, and users', true),
  ('counselor', 'Academic Counselor', 'Lead management, sales pipeline, follow-ups, and student onboarding', true),
  ('trainer', 'Trainer / Faculty', 'Assigned batches, course curriculum, and daily student attendance', true),
  ('accountant', 'Accountant', 'Invoices, student fee collection, expenses, and financial reporting', true),
  ('hr_manager', 'HR Manager', 'Employee records, staff attendance, leaves, and payroll processing', true),
  ('placement_officer', 'Placement Officer', 'Hiring partners, job drives, and student placement tracking', true),
  ('viewer', 'Read-Only Viewer', 'Restricted read-only access to approved dashboards and catalogs', true)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.permissions (module, action, code, description) VALUES
  -- Dashboard & Reports
  ('dashboard', 'read', 'dashboard:read', 'View dashboard overview'),
  ('reports', 'read', 'reports:read', 'View analytics and reports'),
  ('reports', 'export', 'reports:export', 'Export CSV and Excel reports'),

  -- CRM
  ('crm', 'read', 'crm:read', 'View assigned leads and follow-ups'),
  ('crm', 'read_all', 'crm:read_all', 'View all leads and follow-ups'),
  ('crm', 'create', 'crm:create', 'Create leads and follow-ups'),
  ('crm', 'update', 'crm:update', 'Update assigned leads and follow-ups'),
  ('crm', 'update_all', 'crm:update_all', 'Update all leads and follow-ups'),
  ('crm', 'delete', 'crm:delete', 'Delete leads, follow-ups, and campaigns'),
  ('crm', 'campaigns_manage', 'crm:campaigns_manage', 'Create and manage marketing campaigns'),
  ('crm', 'export', 'crm:export', 'Export CRM data'),

  -- Students & Academics
  ('students', 'read', 'students:read', 'View students and enrollments'),
  ('students', 'create', 'students:create', 'Create students and enrollments'),
  ('students', 'update', 'students:update', 'Update student and enrollment details'),
  ('students', 'delete', 'students:delete', 'Delete student records'),
  ('students', 'export', 'students:export', 'Export student data'),

  ('academics', 'read', 'academics:read', 'View courses and batches'),
  ('academics', 'courses_manage', 'academics:courses_manage', 'Create and update courses'),
  ('academics', 'batches_manage', 'academics:batches_manage', 'Create and manage all batches'),
  ('academics', 'update_own_batch', 'academics:update_own_batch', 'Update trainer-assigned batches'),
  ('academics', 'delete', 'academics:delete', 'Delete courses or batches'),

  ('attendance', 'read', 'attendance:read', 'View student attendance'),
  ('attendance', 'mark_own', 'attendance:mark_own', 'Mark attendance for assigned batches'),
  ('attendance', 'manage', 'attendance:manage', 'Manage all batch attendance'),
  ('attendance', 'export', 'attendance:export', 'Export attendance logs'),

  -- Finance
  ('finance', 'read', 'finance:read', 'View invoices, payments, and expenses'),
  ('finance', 'create', 'finance:create', 'Create invoices, payments, and expenses'),
  ('finance', 'update', 'finance:update', 'Update financial records'),
  ('finance', 'approve', 'finance:approve', 'Approve expenses and financial adjustments'),
  ('finance', 'delete', 'finance:delete', 'Delete draft financial records'),
  ('finance', 'export', 'finance:export', 'Export financial data'),

  -- HR & Payroll
  ('hr', 'read', 'hr:read', 'View employee records and staff attendance'),
  ('hr', 'create', 'hr:create', 'Create employee profiles'),
  ('hr', 'update', 'hr:update', 'Update employee profiles and attendance'),
  ('hr', 'approve', 'hr:approve', 'Approve or reject leave requests'),
  ('hr', 'delete', 'hr:delete', 'Delete HR records'),
  ('hr', 'payroll_read', 'hr:payroll_read', 'View payroll runs'),
  ('hr', 'payroll_manage', 'hr:payroll_manage', 'Run and finalize monthly payroll'),
  ('hr', 'export', 'hr:export', 'Export HR and payroll data'),

  -- Inventory
  ('inventory', 'read', 'inventory:read', 'View academy assets and allocations'),
  ('inventory', 'create', 'inventory:create', 'Add academy assets'),
  ('inventory', 'update', 'inventory:update', 'Update and allocate assets'),
  ('inventory', 'delete', 'inventory:delete', 'Delete assets'),
  ('inventory', 'export', 'inventory:export', 'Export inventory records'),

  -- Placement
  ('placement', 'read', 'placement:read', 'View companies, job drives, and applications'),
  ('placement', 'create', 'placement:create', 'Create companies, job drives, and applications'),
  ('placement', 'update', 'placement:update', 'Update placement pipeline and offers'),
  ('placement', 'delete', 'placement:delete', 'Delete placement records'),
  ('placement', 'export', 'placement:export', 'Export placement reports'),

  -- Users, Settings, Automation & Audit
  ('users', 'read', 'users:read', 'View employee user accounts'),
  ('users', 'create', 'users:create', 'Invite and create employee accounts'),
  ('users', 'update', 'users:update', 'Edit employee accounts and role assignments'),
  ('settings', 'manage_roles', 'settings:manage_roles', 'Manage RBAC roles and permissions'),
  ('automation', 'manage', 'automation:manage', 'Configure n8n webhooks and inspect logs'),
  ('audit', 'read', 'audit:read', 'View immutable system audit logs')
ON CONFLICT (code) DO NOTHING;

-- Assign permissions per role (super_admin automatically gets all via private.has_permission, plus explicit grants for completeness)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.slug = 'super_admin'
ON CONFLICT DO NOTHING;

-- Admin: everything except settings:manage_roles
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code NOT IN ('settings:manage_roles')
WHERE r.slug = 'admin'
ON CONFLICT DO NOTHING;

-- Counselor
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard:read', 'reports:read',
  'crm:read', 'crm:create', 'crm:update', 'crm:campaigns_manage', 'crm:export',
  'students:read', 'students:create', 'academics:read', 'attendance:read',
  'finance:read', 'inventory:read', 'placement:read'
)
WHERE r.slug = 'counselor'
ON CONFLICT DO NOTHING;

-- Trainer
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard:read', 'reports:read',
  'students:read', 'academics:read', 'academics:update_own_batch',
  'attendance:read', 'attendance:mark_own', 'placement:read'
)
WHERE r.slug = 'trainer'
ON CONFLICT DO NOTHING;

-- Accountant
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard:read', 'reports:read', 'reports:export',
  'crm:read', 'students:read', 'academics:read',
  'finance:read', 'finance:create', 'finance:update', 'finance:approve', 'finance:export',
  'hr:payroll_read', 'inventory:read'
)
WHERE r.slug = 'accountant'
ON CONFLICT DO NOTHING;

-- HR Manager
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard:read', 'reports:read', 'reports:export',
  'hr:read', 'hr:create', 'hr:update', 'hr:approve', 'hr:payroll_read', 'hr:payroll_manage', 'hr:export',
  'inventory:read', 'users:read'
)
WHERE r.slug = 'hr_manager'
ON CONFLICT DO NOTHING;

-- Placement Officer
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard:read', 'reports:read', 'reports:export',
  'students:read', 'academics:read',
  'placement:read', 'placement:create', 'placement:update', 'placement:export'
)
WHERE r.slug = 'placement_officer'
ON CONFLICT DO NOTHING;

-- Viewer
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard:read', 'academics:read'
)
WHERE r.slug = 'viewer'
ON CONFLICT DO NOTHING;
