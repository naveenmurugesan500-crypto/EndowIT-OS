-- Migration 0015 (Milestone 5): Complete HR & Payroll ERP Integrated with Double-Entry Finance
-- Forward-only migration extending employees, staff_attendance, leave_requests, payroll_runs,
-- chart_of_accounts, journal_entries, bank_transactions, and storage for private employee documents.

-- 1. Finance Integration Extensions (COA HR Sub-Accounts & Journal/Bank Source Types)
INSERT INTO public.chart_of_accounts (code, name, account_type, sub_type, normal_balance, is_group, is_system, description) VALUES
  ('1410', 'Employee Salary Advances', 'asset', 'current_asset', 'debit', false, true, 'Recoverable salary advances issued to staff'),
  ('2210', 'PF & PT Statutory Payable', 'liability', 'payroll_payable', 'credit', false, true, 'Provident Fund and Professional Tax payable'),
  ('2220', 'TDS Payable - Salaries', 'liability', 'payroll_payable', 'credit', false, true, 'Income tax TDS deducted on employee payroll'),
  ('5210', 'Employee Expense Reimbursements', 'expense', 'payroll', 'debit', false, true, 'Approved staff out-of-pocket reimbursements'),
  ('5220', 'Staff Incentives & Overtime', 'expense', 'payroll', 'debit', false, true, 'Performance bonuses and overtime compensation')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.journal_entries
  DROP CONSTRAINT IF EXISTS journal_entries_source_type_check;

ALTER TABLE public.journal_entries
  ADD CONSTRAINT journal_entries_source_type_check CHECK (
    source_type IN (
      'manual', 'opening_balance', 'invoice', 'payment', 'credit_note', 'refund',
      'expense', 'vendor_bill', 'vendor_payment', 'transfer', 'reversal',
      'payroll_accrual', 'payroll_payment', 'payroll_reversal', 'reimbursement', 'salary_advance'
    )
  );

ALTER TABLE public.bank_transactions
  DROP CONSTRAINT IF EXISTS bank_transactions_tx_type_check;

ALTER TABLE public.bank_transactions
  ADD CONSTRAINT bank_transactions_tx_type_check CHECK (
    tx_type IN (
      'receipt', 'refund', 'expense', 'vendor_payment', 'transfer_in', 'transfer_out',
      'opening', 'adjustment', 'payroll_payment', 'reimbursement', 'salary_advance'
    )
  );

-- 2. Sequential HR Document Numbering (IST Year)
CREATE SEQUENCE IF NOT EXISTS public.employee_code_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.payroll_batch_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.payslip_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.reimbursement_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.salary_advance_seq START 1;

-- 3. Departments, Designations, Work Shifts, Holidays & Leave Types
CREATE TABLE public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_departments_updated_at
  BEFORE UPDATE ON public.departments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.departments (code, name, description) VALUES
  ('management', 'Management & Leadership', 'Executive leadership and campus directors'),
  ('sales_counseling', 'Admissions & Counseling', 'CRM lead qualification and student counseling'),
  ('academics_training', 'Academics & Training', 'Course instructors, mentors, and curriculum team'),
  ('finance', 'Finance & Accounts', 'Accounting, GST compliance, and fee collections'),
  ('hr', 'Human Resources', 'People operations, attendance, and payroll administration'),
  ('placement', 'Placement & Corporate', 'Employer relations and career placement desk'),
  ('operations', 'Campus Operations', 'Facilities, IT labs, and administration')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.designations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL UNIQUE,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  level_grade TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_designations_updated_at
  BEFORE UPDATE ON public.designations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.designations (code, title, department_id, level_grade)
SELECT d.code, d.title, dep.id, d.grade
FROM (
  VALUES
    ('DIR', 'Academy Director', 'management', 'L5'),
    ('MGR', 'Center Manager', 'management', 'L4'),
    ('COUN', 'Admissions Counselor', 'sales_counseling', 'L2'),
    ('TRNR', 'Technical Trainer', 'academics_training', 'L3'),
    ('ACCT', 'Accounts Executive', 'finance', 'L3'),
    ('HRM', 'HR & Payroll Manager', 'hr', 'L4'),
    ('PLAC', 'Placement Officer', 'placement', 'L3'),
    ('EXEC', 'Operations Executive', 'operations', 'L2')
) AS d(code, title, dept_code, grade)
LEFT JOIN public.departments dep ON dep.code = d.dept_code
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.work_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  start_time TIME NOT NULL DEFAULT '09:30:00',
  end_time TIME NOT NULL DEFAULT '18:30:00',
  break_minutes INTEGER NOT NULL DEFAULT 60 CHECK (break_minutes >= 0 AND break_minutes <= 180),
  grace_late_minutes INTEGER NOT NULL DEFAULT 15 CHECK (grace_late_minutes >= 0 AND grace_late_minutes <= 120),
  early_exit_grace_minutes INTEGER NOT NULL DEFAULT 15 CHECK (early_exit_grace_minutes >= 0 AND early_exit_grace_minutes <= 120),
  weekly_off_days INTEGER[] NOT NULL DEFAULT ARRAY[0],
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_work_shifts_updated_at
  BEFORE UPDATE ON public.work_shifts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.work_shifts (code, name, start_time, end_time, break_minutes, grace_late_minutes, weekly_off_days)
VALUES ('GEN', 'General Day Shift (09:30 - 18:30 IST)', '09:30:00', '18:30:00', 60, 15, ARRAY[0])
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.hr_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL,
  name TEXT NOT NULL,
  is_optional BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX uq_hr_holidays_date_branch
  ON public.hr_holidays(holiday_date, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE public.leave_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  annual_quota_days NUMERIC(5, 1) NOT NULL DEFAULT 12 CHECK (annual_quota_days >= 0),
  is_paid BOOLEAN NOT NULL DEFAULT true,
  carry_forward_max NUMERIC(5, 1) NOT NULL DEFAULT 0 CHECK (carry_forward_max >= 0),
  requires_document BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.leave_types (code, name, annual_quota_days, is_paid, carry_forward_max, requires_document) VALUES
  ('casual', 'Casual Leave (CL)', 12.0, true, 0, false),
  ('sick', 'Sick Leave (SL)', 10.0, true, 0, false),
  ('earned', 'Earned Leave (EL)', 15.0, true, 15.0, false),
  ('comp_off', 'Compensatory Off', 12.0, true, 0, false),
  ('unpaid', 'Loss of Pay (LOP)', 365.0, false, 0, false)
ON CONFLICT (code) DO NOTHING;

-- 4. Extend Employees, Attendance, Leave Requests & Add Supporting HR Tables
ALTER TABLE public.employees
  ALTER COLUMN profile_id DROP NOT NULL,
  ALTER COLUMN employee_code SET DEFAULT public.generate_finance_doc_number('EMP', 'public.employee_code_seq');

ALTER TABLE public.employees
  DROP CONSTRAINT IF EXISTS employees_department_check,
  DROP CONSTRAINT IF EXISTS employees_status_check;

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS phone_normalized TEXT,
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT CHECK (gender IS NULL OR gender IN ('male', 'female', 'other')),
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS designation_id UUID REFERENCES public.designations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reporting_manager_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES public.work_shifts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS exit_date DATE,
  ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact_relation TEXT,
  ADD COLUMN IF NOT EXISTS bank_name TEXT,
  ADD COLUMN IF NOT EXISTS ifsc_code TEXT,
  ADD COLUMN IF NOT EXISTS uan_number TEXT,
  ADD COLUMN IF NOT EXISTS aadhaar_last4 TEXT CHECK (aadhaar_last4 IS NULL OR char_length(aadhaar_last4) = 4);

ALTER TABLE public.employees
  ADD CONSTRAINT employees_status_check CHECK (status IN ('active', 'probation', 'on_leave', 'resigned', 'terminated'));

CREATE INDEX IF NOT EXISTS idx_employees_branch ON public.employees(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_employees_phone_norm ON public.employees(phone_normalized) WHERE phone_normalized IS NOT NULL;

CREATE TABLE public.employee_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('offer_letter', 'id_proof', 'pan_card', 'bank_passbook', 'qualification', 'experience_letter', 'other')),
  title TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_employee_documents_emp ON public.employee_documents(employee_id, created_at DESC);

ALTER TABLE public.departments
  ADD COLUMN IF NOT EXISTS head_employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL;

-- Extend Staff Attendance with Branch, Shift & Computed Durations
ALTER TABLE public.staff_attendance
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES public.work_shifts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS working_minutes INTEGER NOT NULL DEFAULT 0 CHECK (working_minutes >= 0),
  ADD COLUMN IF NOT EXISTS late_minutes INTEGER NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  ADD COLUMN IF NOT EXISTS early_departure_minutes INTEGER NOT NULL DEFAULT 0 CHECK (early_departure_minutes >= 0),
  ADD COLUMN IF NOT EXISTS overtime_minutes INTEGER NOT NULL DEFAULT 0 CHECK (overtime_minutes >= 0);

CREATE INDEX IF NOT EXISTS idx_staff_attendance_branch_date ON public.staff_attendance(branch_id, attendance_date DESC);

-- Leave Balances & Extended Leave Requests
CREATE TABLE public.leave_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  year INTEGER NOT NULL CHECK (year >= 2020 AND year <= 2100),
  allocated_days NUMERIC(5, 1) NOT NULL DEFAULT 0 CHECK (allocated_days >= 0),
  used_days NUMERIC(5, 1) NOT NULL DEFAULT 0 CHECK (used_days >= 0),
  remaining_days NUMERIC(5, 1) GENERATED ALWAYS AS (GREATEST(allocated_days - used_days, 0)) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (employee_id, leave_type_id, year)
);

CREATE TRIGGER trg_leave_balances_updated_at
  BEFORE UPDATE ON public.leave_balances
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.leave_requests
  DROP CONSTRAINT IF EXISTS leave_requests_leave_type_check;

ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS leave_type_id UUID REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS days_count NUMERIC(5, 1) NOT NULL DEFAULT 1.0 CHECK (days_count > 0),
  ADD COLUMN IF NOT EXISTS is_paid BOOLEAN NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION private.check_leave_request_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IN ('pending', 'approved') THEN
    IF EXISTS (
      SELECT 1 FROM public.leave_requests lr
      WHERE lr.id <> NEW.id
        AND lr.employee_id = NEW.employee_id
        AND lr.status IN ('pending', 'approved')
        AND lr.start_date <= NEW.end_date
        AND lr.end_date >= NEW.start_date
    ) THEN
      RAISE EXCEPTION 'Leave dates overlap an existing pending or approved request for this employee';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_leave_requests_overlap
  BEFORE INSERT OR UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION private.check_leave_request_overlap();

-- 5. Salary Structures, Advances & Reimbursements
CREATE TABLE public.salary_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  effective_from DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  effective_to DATE,
  basic_inr NUMERIC(12, 2) NOT NULL CHECK (basic_inr >= 0),
  hra_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (hra_inr >= 0),
  conveyance_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (conveyance_inr >= 0),
  special_allowance_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (special_allowance_inr >= 0),
  pf_employee_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (pf_employee_inr >= 0),
  pt_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (pt_inr >= 0),
  tds_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tds_inr >= 0),
  other_deductions_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (other_deductions_inr >= 0),
  gross_salary_inr NUMERIC(12, 2) GENERATED ALWAYS AS (basic_inr + hra_inr + conveyance_inr + special_allowance_inr) STORED,
  total_deductions_inr NUMERIC(12, 2) GENERATED ALWAYS AS (pf_employee_inr + pt_inr + tds_inr + other_deductions_inr) STORED,
  net_salary_inr NUMERIC(12, 2) GENERATED ALWAYS AS (GREATEST((basic_inr + hra_inr + conveyance_inr + special_allowance_inr) - (pf_employee_inr + pt_inr + tds_inr + other_deductions_inr), 0)) STORED,
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX uq_salary_structures_one_active
  ON public.salary_structures(employee_id)
  WHERE is_active = true;

CREATE TRIGGER trg_salary_structures_updated_at
  BEFORE UPDATE ON public.salary_structures
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.salary_advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  advance_number TEXT NOT NULL UNIQUE DEFAULT public.generate_finance_doc_number('ADV', 'public.salary_advance_seq'),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  bank_account_id UUID REFERENCES public.bank_cash_accounts(id) ON DELETE RESTRICT,
  request_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  recovered_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (recovered_inr >= 0),
  balance_inr NUMERIC(12, 2) GENERATED ALWAYS AS (GREATEST(amount_inr - recovered_inr, 0)) STORED,
  monthly_installment_inr NUMERIC(12, 2) NOT NULL CHECK (monthly_installment_inr > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'partially_recovered', 'recovered', 'rejected')),
  journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_salary_advances_emp_status ON public.salary_advances(employee_id, status);

CREATE TRIGGER trg_salary_advances_updated_at
  BEFORE UPDATE ON public.salary_advances
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Monthly Payroll Batches, Extended Payroll Runs & Immutability Controls
CREATE TABLE public.payroll_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_number TEXT NOT NULL UNIQUE DEFAULT public.generate_finance_doc_number('PAY', 'public.payroll_batch_seq'),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  month_year TEXT NOT NULL CHECK (month_year ~ '^\d{4}-\d{2}$'),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'paid', 'reversed')),
  employee_count INTEGER NOT NULL DEFAULT 0 CHECK (employee_count >= 0),
  total_gross_inr NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_gross_inr >= 0),
  total_deductions_inr NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_deductions_inr >= 0),
  total_net_pay_inr NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_net_pay_inr >= 0),
  accrual_journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  payout_journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  reversal_journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  bank_account_id UUID REFERENCES public.bank_cash_accounts(id) ON DELETE RESTRICT,
  paid_on DATE,
  payment_reference TEXT,
  notes TEXT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  reversed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reversed_at TIMESTAMPTZ,
  reversal_reason TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX uq_payroll_batches_branch_month_active
  ON public.payroll_batches(branch_id, month_year)
  WHERE status <> 'reversed';

CREATE TRIGGER trg_payroll_batches_updated_at
  BEFORE UPDATE ON public.payroll_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.payroll_runs
  DROP CONSTRAINT IF EXISTS payroll_runs_employee_id_month_year_key,
  DROP CONSTRAINT IF EXISTS payroll_runs_status_check;

ALTER TABLE public.payroll_runs
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS payroll_batch_id UUID REFERENCES public.payroll_batches(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS payslip_number TEXT UNIQUE DEFAULT public.generate_finance_doc_number('SLIP', 'public.payslip_seq'),
  ADD COLUMN IF NOT EXISTS working_days NUMERIC(5, 1) NOT NULL DEFAULT 30 CHECK (working_days > 0),
  ADD COLUMN IF NOT EXISTS paid_days NUMERIC(5, 1) NOT NULL DEFAULT 30 CHECK (paid_days >= 0),
  ADD COLUMN IF NOT EXISTS lop_days NUMERIC(5, 1) NOT NULL DEFAULT 0 CHECK (lop_days >= 0),
  ADD COLUMN IF NOT EXISTS hra_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (hra_inr >= 0),
  ADD COLUMN IF NOT EXISTS other_allowances_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (other_allowances_inr >= 0),
  ADD COLUMN IF NOT EXISTS incentives_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (incentives_inr >= 0),
  ADD COLUMN IF NOT EXISTS overtime_pay_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (overtime_pay_inr >= 0),
  ADD COLUMN IF NOT EXISTS reimbursements_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reimbursements_inr >= 0),
  ADD COLUMN IF NOT EXISTS lop_deduction_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (lop_deduction_inr >= 0),
  ADD COLUMN IF NOT EXISTS pf_deduction_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (pf_deduction_inr >= 0),
  ADD COLUMN IF NOT EXISTS pt_deduction_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (pt_deduction_inr >= 0),
  ADD COLUMN IF NOT EXISTS tds_deduction_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tds_deduction_inr >= 0),
  ADD COLUMN IF NOT EXISTS advance_deduction_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (advance_deduction_inr >= 0),
  ADD COLUMN IF NOT EXISTS other_deductions_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (other_deductions_inr >= 0),
  ADD COLUMN IF NOT EXISTS accrual_journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS payout_journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT;

ALTER TABLE public.payroll_runs
  ADD CONSTRAINT payroll_runs_status_check CHECK (status IN ('draft', 'approved', 'paid', 'reversed'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_payroll_runs_emp_month_active
  ON public.payroll_runs(employee_id, month_year)
  WHERE status <> 'reversed';

CREATE INDEX IF NOT EXISTS idx_payroll_runs_batch ON public.payroll_runs(payroll_batch_id);

CREATE TABLE public.employee_reimbursements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_number TEXT NOT NULL UNIQUE DEFAULT public.generate_finance_doc_number('RMB', 'public.reimbursement_seq'),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  claim_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  category TEXT NOT NULL CHECK (category IN ('travel', 'internet', 'training', 'medical', 'meals', 'office', 'other')),
  title TEXT NOT NULL,
  description TEXT,
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'rejected')),
  payroll_batch_id UUID REFERENCES public.payroll_batches(id) ON DELETE SET NULL,
  bank_account_id UUID REFERENCES public.bank_cash_accounts(id) ON DELETE RESTRICT,
  journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_reimbursements_branch_status ON public.employee_reimbursements(branch_id, status);

CREATE TRIGGER trg_employee_reimbursements_updated_at
  BEFORE UPDATE ON public.employee_reimbursements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Strict Immutability on Posted/Approved/Paid Payroll Batches & Runs
CREATE OR REPLACE FUNCTION private.payroll_batches_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('approved', 'paid', 'reversed') THEN
      RAISE EXCEPTION 'Posted payroll batch (%) is immutable and cannot be deleted; use payroll reversal', OLD.batch_number;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('paid', 'reversed') THEN
    RAISE EXCEPTION 'Payroll batch (%) is sealed as % and cannot be modified', OLD.batch_number, OLD.status;
  END IF;

  IF OLD.status = 'approved' THEN
    IF NEW.status IN ('paid', 'reversed')
       AND NEW.branch_id = OLD.branch_id
       AND NEW.month_year = OLD.month_year
       AND NEW.total_gross_inr = OLD.total_gross_inr
       AND NEW.total_net_pay_inr = OLD.total_net_pay_inr THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Approved payroll batch (%) is immutable; pay or reverse it instead', OLD.batch_number;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payroll_batches_immutable
  BEFORE UPDATE OR DELETE ON public.payroll_batches
  FOR EACH ROW EXECUTE FUNCTION private.payroll_batches_immutable();

CREATE OR REPLACE FUNCTION private.payroll_runs_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('approved', 'paid', 'reversed') THEN
      RAISE EXCEPTION 'Posted payslip (%) is immutable and cannot be deleted', OLD.payslip_number;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status IN ('paid', 'reversed') THEN
    RAISE EXCEPTION 'Payslip (%) is sealed as % and cannot be modified', OLD.payslip_number, OLD.status;
  END IF;

  IF OLD.status = 'approved' THEN
    IF NEW.status IN ('paid', 'reversed')
       AND NEW.employee_id = OLD.employee_id
       AND NEW.month_year = OLD.month_year
       AND NEW.basic_inr = OLD.basic_inr
       AND NEW.allowances_inr = OLD.allowances_inr
       AND NEW.deductions_inr = OLD.deductions_inr THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Approved payslip (%) is immutable and cannot be modified', OLD.payslip_number;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_payroll_runs_immutable
  BEFORE UPDATE OR DELETE ON public.payroll_runs
  FOR EACH ROW EXECUTE FUNCTION private.payroll_runs_immutable();

-- 7. Performance Cycles & Appraisals
CREATE TABLE public.performance_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'closed')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date >= start_date)
);

INSERT INTO public.performance_cycles (code, name, start_date, end_date, status)
VALUES ('CY2026-H2', 'H2 2026 Performance Appraisal', '2026-07-01', '2026-12-31', 'active')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE public.performance_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id UUID NOT NULL REFERENCES public.performance_cycles(id) ON DELETE RESTRICT,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  goals_summary TEXT NOT NULL,
  achievements TEXT,
  rating_score NUMERIC(3, 2) NOT NULL CHECK (rating_score >= 1.0 AND rating_score <= 5.0),
  rating_band TEXT NOT NULL CHECK (rating_band IN ('outstanding', 'exceeds', 'meets', 'needs_improvement', 'unsatisfactory')),
  recommended_increment_pct NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (recommended_increment_pct >= 0 AND recommended_increment_pct <= 100),
  reviewer_comments TEXT,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('draft', 'submitted', 'acknowledged')),
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (cycle_id, employee_id)
);

CREATE TRIGGER trg_performance_reviews_updated_at
  BEFORE UPDATE ON public.performance_reviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Reporting Views (SECURITY INVOKER)
CREATE OR REPLACE VIEW public.hr_monthly_attendance_v
WITH (security_invoker = true) AS
SELECT
  e.id AS employee_id,
  e.employee_code,
  COALESCE(e.full_name, p.full_name) AS employee_name,
  e.branch_id,
  to_char(sa.attendance_date, 'YYYY-MM') AS month_year,
  COUNT(*) FILTER (WHERE sa.status = 'present')::integer AS present_days,
  COUNT(*) FILTER (WHERE sa.status = 'half_day')::integer AS half_days,
  COUNT(*) FILTER (WHERE sa.status = 'absent')::integer AS absent_days,
  COUNT(*) FILTER (WHERE sa.status = 'on_leave')::integer AS leave_days,
  COUNT(*) FILTER (WHERE sa.late_minutes > 0)::integer AS late_days,
  COALESCE(SUM(sa.working_minutes), 0)::integer AS total_working_minutes,
  COALESCE(SUM(sa.overtime_minutes), 0)::integer AS total_overtime_minutes
FROM public.staff_attendance sa
JOIN public.employees e ON e.id = sa.employee_id
LEFT JOIN public.profiles p ON p.id = e.profile_id
GROUP BY e.id, e.employee_code, COALESCE(e.full_name, p.full_name), e.branch_id, to_char(sa.attendance_date, 'YYYY-MM');

-- 9. Private Storage Bucket for Employee Documents
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'employee-documents',
  'employee-documents',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "employee_docs_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "employee_docs_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "employee_docs_storage_delete" ON storage.objects;

CREATE POLICY "employee_docs_storage_select" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = ((storage.foldername(objects.name))[1])::uuid
        AND (
          ((private.has_permission('hr.employees.view') OR private.has_permission('hr:read')) AND private.can_access_branch(e.branch_id))
          OR e.profile_id = (SELECT auth.uid())
        )
    )
  );

CREATE POLICY "employee_docs_storage_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'employee-documents'
    AND (private.has_permission('hr.employees.manage') OR private.has_permission('hr:create'))
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = ((storage.foldername(objects.name))[1])::uuid
        AND private.can_access_branch(e.branch_id)
    )
  );

CREATE POLICY "employee_docs_storage_delete" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND (private.has_permission('hr.employees.manage') OR private.has_permission('hr:delete'))
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = ((storage.foldername(objects.name))[1])::uuid
        AND private.can_access_branch(e.branch_id)
    )
  );

-- 10. Granular HR RBAC Permissions (23 permissions synchronized with matrix.ts)
INSERT INTO public.permissions (module, action, code, description) VALUES
  ('hr', 'organization.view', 'hr.organization.view', 'View departments, designations, shifts, and holidays'),
  ('hr', 'organization.manage', 'hr.organization.manage', 'Create and manage departments, designations, shifts, and holidays'),
  ('hr', 'employees.view', 'hr.employees.view', 'View non-sensitive branch employee directory'),
  ('hr', 'employees.manage', 'hr.employees.manage', 'Register and update employee profiles and documents'),
  ('hr', 'employees.sensitive', 'hr.employees.sensitive', 'View masked PAN, bank details, and personal employee metadata'),
  ('hr', 'attendance.view', 'hr.attendance.view', 'View branch staff attendance logs and reports'),
  ('hr', 'attendance.manage', 'hr.attendance.manage', 'Mark and adjust staff attendance records'),
  ('hr', 'attendance.self', 'hr.attendance.self', 'Self check-in and check-out for own employee record'),
  ('hr', 'leave.view', 'hr.leave.view', 'View staff leave requests and balances'),
  ('hr', 'leave.apply', 'hr.leave.apply', 'Submit own leave requests'),
  ('hr', 'leave.approve', 'hr.leave.approve', 'Approve or reject staff leave applications'),
  ('hr', 'salary.view', 'hr.salary.view', 'View employee salary structures and salary advances'),
  ('hr', 'salary.manage', 'hr.salary.manage', 'Configure employee salary structures and issue salary advances'),
  ('hr', 'payroll.view', 'hr.payroll.view', 'View monthly payroll batches and payslips'),
  ('hr', 'payroll.manage', 'hr.payroll.manage', 'Generate and edit draft monthly payroll batches'),
  ('hr', 'payroll.approve', 'hr.payroll.approve', 'Approve payroll accrual and disburse salary payments via Finance GL'),
  ('hr', 'payroll.reverse', 'hr.payroll.reverse', 'Reverse unpaid accrued payroll batches via Finance GL reversal'),
  ('hr', 'reimbursements.manage', 'hr.reimbursements.manage', 'Submit employee expense reimbursement claims'),
  ('hr', 'reimbursements.approve', 'hr.reimbursements.approve', 'Approve and pay employee reimbursements via Finance GL'),
  ('hr', 'performance.view', 'hr.performance.view', 'View appraisal cycles and employee performance reviews'),
  ('hr', 'performance.manage', 'hr.performance.manage', 'Manage appraisal cycles and submit employee reviews'),
  ('hr', 'analytics.view', 'hr.analytics.view', 'View HR analytics dashboard'),
  ('hr', 'reports.export', 'hr.reports.export', 'Export HR, attendance, and payroll CSV/Excel files')
ON CONFLICT (code) DO NOTHING;

-- Grants: super_admin & admin (all 23 hr.* permissions)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code LIKE 'hr.%'
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;

-- Grants: hr_manager (full HR operations + payroll draft/view + self-service)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'hr.organization.view', 'hr.organization.manage',
  'hr.employees.view', 'hr.employees.manage', 'hr.employees.sensitive',
  'hr.attendance.view', 'hr.attendance.manage', 'hr.attendance.self',
  'hr.leave.view', 'hr.leave.apply', 'hr.leave.approve',
  'hr.salary.view', 'hr.salary.manage',
  'hr.payroll.view', 'hr.payroll.manage',
  'hr.reimbursements.manage', 'hr.reimbursements.approve',
  'hr.performance.view', 'hr.performance.manage',
  'hr.analytics.view', 'hr.reports.export'
)
WHERE r.slug = 'hr_manager'
ON CONFLICT DO NOTHING;

-- Grants: accountant (salary view + payroll approve/pay/reverse + reimbursement payout + analytics/export + self)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'hr.organization.view',
  'hr.employees.view', 'hr.employees.sensitive',
  'hr.attendance.view', 'hr.attendance.self',
  'hr.leave.apply',
  'hr.salary.view',
  'hr.payroll.view', 'hr.payroll.approve', 'hr.payroll.reverse',
  'hr.reimbursements.manage', 'hr.reimbursements.approve',
  'hr.analytics.view', 'hr.reports.export'
)
WHERE r.slug = 'accountant'
ON CONFLICT DO NOTHING;

-- Grants: team_manager (non-sensitive employee directory + attendance + leave approval + performance + self-service; NO salary/payroll view!)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'hr.organization.view',
  'hr.employees.view',
  'hr.attendance.view', 'hr.attendance.manage', 'hr.attendance.self',
  'hr.leave.view', 'hr.leave.apply', 'hr.leave.approve',
  'hr.reimbursements.manage',
  'hr.performance.view', 'hr.performance.manage',
  'hr.analytics.view'
)
WHERE r.slug = 'team_manager'
ON CONFLICT DO NOTHING;

-- Grants: counselor, trainer, placement_officer (self-service only)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN ('hr.attendance.self', 'hr.leave.apply', 'hr.reimbursements.manage')
WHERE r.slug IN ('counselor', 'trainer', 'placement_officer')
ON CONFLICT DO NOTHING;

-- Also allow Accountant / HR Manager / Admin to post payroll JVs via journal_entries / journal_lines / bank_cash_accounts / bank_transactions RLS
DROP POLICY IF EXISTS "journal_entries_insert" ON public.journal_entries;
CREATE POLICY "journal_entries_insert" ON public.journal_entries FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.journals.post') OR private.has_permission('finance.journals.reverse') OR private.has_permission('finance.invoices.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.banking.manage') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.reverse') OR private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.salary.manage')) AND private.can_access_branch(branch_id));

DROP POLICY IF EXISTS "journal_lines_insert" ON public.journal_lines;
CREATE POLICY "journal_lines_insert" ON public.journal_lines FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.journals.post') OR private.has_permission('finance.journals.reverse') OR private.has_permission('finance.invoices.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.banking.manage') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.reverse') OR private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.salary.manage')) AND private.can_access_branch(branch_id));

DROP POLICY IF EXISTS "bank_tx_insert" ON public.bank_transactions;
CREATE POLICY "bank_tx_insert" ON public.bank_transactions FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.banking.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.journals.post') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.salary.manage')) AND private.can_access_branch(branch_id));

DROP POLICY IF EXISTS "bank_cash_manage" ON public.bank_cash_accounts;
CREATE POLICY "bank_cash_manage" ON public.bank_cash_accounts FOR ALL TO authenticated
  USING ((private.has_permission('finance.banking.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.journals.post') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.salary.manage')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('finance.banking.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.journals.post') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.salary.manage')) AND private.can_access_branch(branch_id));

DROP POLICY IF EXISTS "bank_cash_select" ON public.bank_cash_accounts;
CREATE POLICY "bank_cash_select" ON public.bank_cash_accounts FOR SELECT TO authenticated
  USING ((private.has_permission('finance.banking.view') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance:read') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.salary.manage')) AND private.can_access_branch(branch_id));

-- 11. Branch-Isolated RLS Policies for All HR Tables
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.designations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_reimbursements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_reviews ENABLE ROW LEVEL SECURITY;

-- Org & Policy Reference Tables
CREATE POLICY "departments_select" ON public.departments FOR SELECT TO authenticated USING (true);
CREATE POLICY "departments_manage" ON public.departments FOR ALL TO authenticated
  USING (private.has_permission('hr.organization.manage'))
  WITH CHECK (private.has_permission('hr.organization.manage'));

CREATE POLICY "designations_select" ON public.designations FOR SELECT TO authenticated USING (true);
CREATE POLICY "designations_manage" ON public.designations FOR ALL TO authenticated
  USING (private.has_permission('hr.organization.manage'))
  WITH CHECK (private.has_permission('hr.organization.manage'));

CREATE POLICY "work_shifts_select" ON public.work_shifts FOR SELECT TO authenticated USING (true);
CREATE POLICY "work_shifts_manage" ON public.work_shifts FOR ALL TO authenticated
  USING (private.has_permission('hr.organization.manage'))
  WITH CHECK (private.has_permission('hr.organization.manage'));

CREATE POLICY "hr_holidays_select" ON public.hr_holidays FOR SELECT TO authenticated
  USING (branch_id IS NULL OR private.can_access_branch(branch_id));
CREATE POLICY "hr_holidays_manage" ON public.hr_holidays FOR ALL TO authenticated
  USING (private.has_permission('hr.organization.manage') AND (branch_id IS NULL OR private.can_access_branch(branch_id)))
  WITH CHECK (private.has_permission('hr.organization.manage') AND (branch_id IS NULL OR private.can_access_branch(branch_id)));

CREATE POLICY "leave_types_select" ON public.leave_types FOR SELECT TO authenticated USING (true);
CREATE POLICY "leave_types_manage" ON public.leave_types FOR ALL TO authenticated
  USING (private.has_permission('hr.organization.manage'))
  WITH CHECK (private.has_permission('hr.organization.manage'));

-- Upgrade employees RLS to strictly enforce branch isolation
DROP POLICY IF EXISTS "employees_select" ON public.employees;
DROP POLICY IF EXISTS "employees_insert" ON public.employees;
DROP POLICY IF EXISTS "employees_update" ON public.employees;
DROP POLICY IF EXISTS "employees_delete" ON public.employees;

CREATE POLICY "employees_select" ON public.employees FOR SELECT TO authenticated
  USING (
    profile_id = (SELECT auth.uid())
    OR ((private.has_permission('hr.employees.view') OR private.has_permission('hr:read')) AND private.can_access_branch(branch_id))
  );
CREATE POLICY "employees_insert" ON public.employees FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('hr.employees.manage') OR private.has_permission('hr:create')) AND private.can_access_branch(branch_id));
CREATE POLICY "employees_update" ON public.employees FOR UPDATE TO authenticated
  USING ((private.has_permission('hr.employees.manage') OR private.has_permission('hr:update')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('hr.employees.manage') OR private.has_permission('hr:update')) AND private.can_access_branch(branch_id));
CREATE POLICY "employees_delete" ON public.employees FOR DELETE TO authenticated
  USING (private.has_permission('hr:delete') AND private.can_access_branch(branch_id));

CREATE POLICY "employee_documents_select" ON public.employee_documents FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_documents.employee_id AND e.profile_id = (SELECT auth.uid()))
    OR ((private.has_permission('hr.employees.view') OR private.has_permission('hr:read')) AND private.can_access_branch(branch_id))
  );
CREATE POLICY "employee_documents_manage" ON public.employee_documents FOR ALL TO authenticated
  USING ((private.has_permission('hr.employees.manage') OR private.has_permission('hr:update')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('hr.employees.manage') OR private.has_permission('hr:create')) AND private.can_access_branch(branch_id));

-- Upgrade staff_attendance RLS
DROP POLICY IF EXISTS "staff_attendance_select" ON public.staff_attendance;
DROP POLICY IF EXISTS "staff_attendance_insert" ON public.staff_attendance;
DROP POLICY IF EXISTS "staff_attendance_update" ON public.staff_attendance;
DROP POLICY IF EXISTS "staff_attendance_delete" ON public.staff_attendance;

CREATE POLICY "staff_attendance_select" ON public.staff_attendance FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.employees e WHERE e.id = staff_attendance.employee_id AND e.profile_id = (SELECT auth.uid()))
    OR ((private.has_permission('hr.attendance.view') OR private.has_permission('hr:read')) AND private.can_access_branch(branch_id))
  );
CREATE POLICY "staff_attendance_insert" ON public.staff_attendance FOR INSERT TO authenticated
  WITH CHECK (
    (
      (private.has_permission('hr.attendance.manage') OR private.has_permission('hr:update'))
      AND private.can_access_branch(branch_id)
    )
    OR (
      private.has_permission('hr.attendance.self')
      AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = staff_attendance.employee_id AND e.profile_id = (SELECT auth.uid()))
    )
  );
CREATE POLICY "staff_attendance_update" ON public.staff_attendance FOR UPDATE TO authenticated
  USING (
    (
      (private.has_permission('hr.attendance.manage') OR private.has_permission('hr:update'))
      AND private.can_access_branch(branch_id)
    )
    OR (
      private.has_permission('hr.attendance.self')
      AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = staff_attendance.employee_id AND e.profile_id = (SELECT auth.uid()))
    )
  )
  WITH CHECK (
    (
      (private.has_permission('hr.attendance.manage') OR private.has_permission('hr:update'))
      AND private.can_access_branch(branch_id)
    )
    OR (
      private.has_permission('hr.attendance.self')
      AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = staff_attendance.employee_id AND e.profile_id = (SELECT auth.uid()))
    )
  );

-- Upgrade leave_requests & leave_balances RLS
DROP POLICY IF EXISTS "leave_requests_select" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_insert_self_or_hr" ON public.leave_requests;
DROP POLICY IF EXISTS "leave_requests_update_hr_or_cancel_own" ON public.leave_requests;

CREATE POLICY "leave_requests_select" ON public.leave_requests FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.employees e WHERE e.id = leave_requests.employee_id AND e.profile_id = (SELECT auth.uid()))
    OR ((private.has_permission('hr.leave.view') OR private.has_permission('hr:read')) AND private.can_access_branch(branch_id))
  );
CREATE POLICY "leave_requests_insert" ON public.leave_requests FOR INSERT TO authenticated
  WITH CHECK (
    (
      (private.has_permission('hr.leave.approve') OR private.has_permission('hr:create'))
      AND private.can_access_branch(branch_id)
    )
    OR (
      private.has_permission('hr.leave.apply')
      AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = leave_requests.employee_id AND e.profile_id = (SELECT auth.uid()))
    )
  );
CREATE POLICY "leave_requests_update" ON public.leave_requests FOR UPDATE TO authenticated
  USING (
    ((private.has_permission('hr.leave.approve') OR private.has_permission('hr:approve')) AND private.can_access_branch(branch_id))
    OR (status = 'pending' AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = leave_requests.employee_id AND e.profile_id = (SELECT auth.uid())))
  )
  WITH CHECK (
    ((private.has_permission('hr.leave.approve') OR private.has_permission('hr:approve')) AND private.can_access_branch(branch_id))
    OR (status IN ('pending', 'cancelled') AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = leave_requests.employee_id AND e.profile_id = (SELECT auth.uid())))
  );

CREATE POLICY "leave_balances_select" ON public.leave_balances FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = leave_balances.employee_id
        AND (
          e.profile_id = (SELECT auth.uid())
          OR ((private.has_permission('hr.leave.view') OR private.has_permission('hr:read')) AND private.can_access_branch(e.branch_id))
        )
    )
  );
CREATE POLICY "leave_balances_manage" ON public.leave_balances FOR ALL TO authenticated
  USING (
    (private.has_permission('hr.leave.approve') OR private.has_permission('hr.employees.manage'))
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = leave_balances.employee_id AND private.can_access_branch(e.branch_id))
  )
  WITH CHECK (
    (private.has_permission('hr.leave.approve') OR private.has_permission('hr.employees.manage'))
    AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = leave_balances.employee_id AND private.can_access_branch(e.branch_id))
  );

-- Salary Structures & Advances (strictly restricted to authorized HR/Finance users + own employee record)
CREATE POLICY "salary_structures_select" ON public.salary_structures FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.employees e WHERE e.id = salary_structures.employee_id AND e.profile_id = (SELECT auth.uid()))
    OR (private.has_permission('hr.salary.view') AND private.can_access_branch(branch_id))
  );
CREATE POLICY "salary_structures_manage" ON public.salary_structures FOR ALL TO authenticated
  USING (private.has_permission('hr.salary.manage') AND private.can_access_branch(branch_id))
  WITH CHECK (private.has_permission('hr.salary.manage') AND private.can_access_branch(branch_id));

CREATE POLICY "salary_advances_select" ON public.salary_advances FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.employees e WHERE e.id = salary_advances.employee_id AND e.profile_id = (SELECT auth.uid()))
    OR (private.has_permission('hr.salary.view') AND private.can_access_branch(branch_id))
  );
CREATE POLICY "salary_advances_insert" ON public.salary_advances FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('hr.salary.manage') AND private.can_access_branch(branch_id))
    OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = salary_advances.employee_id AND e.profile_id = (SELECT auth.uid()))
  );
CREATE POLICY "salary_advances_update" ON public.salary_advances FOR UPDATE TO authenticated
  USING ((private.has_permission('hr.salary.manage') OR private.has_permission('hr.payroll.approve')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('hr.salary.manage') OR private.has_permission('hr.payroll.approve')) AND private.can_access_branch(branch_id));

-- Payroll Batches & Upgraded Payroll Runs
CREATE POLICY "payroll_batches_select" ON public.payroll_batches FOR SELECT TO authenticated
  USING ((private.has_permission('hr.payroll.view') OR private.has_permission('hr:payroll_read')) AND private.can_access_branch(branch_id));
CREATE POLICY "payroll_batches_manage" ON public.payroll_batches FOR ALL TO authenticated
  USING ((private.has_permission('hr.payroll.manage') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.reverse') OR private.has_permission('hr:payroll_manage')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('hr.payroll.manage') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.reverse') OR private.has_permission('hr:payroll_manage')) AND private.can_access_branch(branch_id));

DROP POLICY IF EXISTS "payroll_runs_select" ON public.payroll_runs;
DROP POLICY IF EXISTS "payroll_runs_insert" ON public.payroll_runs;
DROP POLICY IF EXISTS "payroll_runs_update" ON public.payroll_runs;
DROP POLICY IF EXISTS "payroll_runs_delete" ON public.payroll_runs;

CREATE POLICY "payroll_runs_select" ON public.payroll_runs FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.employees e WHERE e.id = payroll_runs.employee_id AND e.profile_id = (SELECT auth.uid()))
    OR ((private.has_permission('hr.payroll.view') OR private.has_permission('hr:payroll_read')) AND private.can_access_branch(branch_id))
  );
CREATE POLICY "payroll_runs_insert" ON public.payroll_runs FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('hr.payroll.manage') OR private.has_permission('hr:payroll_manage')) AND private.can_access_branch(branch_id));
CREATE POLICY "payroll_runs_update" ON public.payroll_runs FOR UPDATE TO authenticated
  USING ((private.has_permission('hr.payroll.manage') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.reverse') OR private.has_permission('hr:payroll_manage')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('hr.payroll.manage') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.reverse') OR private.has_permission('hr:payroll_manage')) AND private.can_access_branch(branch_id));
CREATE POLICY "payroll_runs_delete" ON public.payroll_runs FOR DELETE TO authenticated
  USING ((private.has_permission('hr.payroll.manage') OR private.has_permission('hr:delete')) AND status = 'draft' AND private.can_access_branch(branch_id));

-- Reimbursements & Performance Reviews
CREATE POLICY "reimbursements_select" ON public.employee_reimbursements FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_reimbursements.employee_id AND e.profile_id = (SELECT auth.uid()))
    OR ((private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.payroll.view') OR private.has_permission('hr.analytics.view')) AND private.can_access_branch(branch_id))
  );
CREATE POLICY "reimbursements_insert" ON public.employee_reimbursements FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('hr.reimbursements.approve') AND private.can_access_branch(branch_id))
    OR (private.has_permission('hr.reimbursements.manage') AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_reimbursements.employee_id AND e.profile_id = (SELECT auth.uid())))
  );
CREATE POLICY "reimbursements_update" ON public.employee_reimbursements FOR UPDATE TO authenticated
  USING ((private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.reverse')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('hr.reimbursements.approve') OR private.has_permission('hr.payroll.approve') OR private.has_permission('hr.payroll.reverse')) AND private.can_access_branch(branch_id));

CREATE POLICY "performance_cycles_select" ON public.performance_cycles FOR SELECT TO authenticated USING (true);
CREATE POLICY "performance_cycles_manage" ON public.performance_cycles FOR ALL TO authenticated
  USING (private.has_permission('hr.performance.manage'))
  WITH CHECK (private.has_permission('hr.performance.manage'));

CREATE POLICY "performance_reviews_select" ON public.performance_reviews FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.employees e WHERE e.id = performance_reviews.employee_id AND e.profile_id = (SELECT auth.uid()))
    OR (private.has_permission('hr.performance.view') AND private.can_access_branch(branch_id))
  );
CREATE POLICY "performance_reviews_manage" ON public.performance_reviews FOR ALL TO authenticated
  USING (private.has_permission('hr.performance.manage') AND private.can_access_branch(branch_id))
  WITH CHECK (private.has_permission('hr.performance.manage') AND private.can_access_branch(branch_id));

