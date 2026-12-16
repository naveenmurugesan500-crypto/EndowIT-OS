-- Migration 0005: HR & Payroll

-- 1. Employees (sensitive fields masked/restricted via RLS)
CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE RESTRICT,
  employee_code TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL CHECK (department IN ('management', 'sales_counseling', 'academics_training', 'finance', 'hr', 'placement', 'operations')),
  designation TEXT NOT NULL,
  joining_date DATE NOT NULL,
  employment_type TEXT NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'intern')),
  base_salary_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (base_salary_inr >= 0),
  bank_account_last4 TEXT CHECK (bank_account_last4 IS NULL OR char_length(bank_account_last4) = 4),
  pan_masked TEXT,
  emergency_contact TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_leave', 'resigned', 'terminated')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_employees_department ON public.employees(department);
CREATE INDEX idx_employees_status ON public.employees(status);

CREATE TRIGGER trg_employees_updated_at
  BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Staff Attendance
CREATE TABLE public.staff_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  check_in TIMESTAMPTZ,
  check_out TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'half_day', 'on_leave', 'holiday', 'weekend')),
  notes TEXT,
  marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (employee_id, attendance_date)
);

CREATE INDEX idx_staff_attendance_date ON public.staff_attendance(attendance_date DESC);

CREATE TRIGGER trg_staff_attendance_updated_at
  BEFORE UPDATE ON public.staff_attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Leave Requests
CREATE TABLE public.leave_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('casual', 'sick', 'earned', 'unpaid', 'comp_off')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date >= start_date)
);

CREATE INDEX idx_leave_requests_employee_status ON public.leave_requests(employee_id, status);

CREATE TRIGGER trg_leave_requests_updated_at
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Payroll Runs
CREATE TABLE public.payroll_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  month_year TEXT NOT NULL CHECK (month_year ~ '^\d{4}-\d{2}$'),
  basic_inr NUMERIC(12, 2) NOT NULL CHECK (basic_inr >= 0),
  allowances_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (allowances_inr >= 0),
  deductions_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (deductions_inr >= 0),
  net_pay_inr NUMERIC(12, 2) GENERATED ALWAYS AS (GREATEST(basic_inr + allowances_inr - deductions_inr, 0)) STORED,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'paid')),
  paid_on DATE,
  payment_reference TEXT,
  processed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (employee_id, month_year)
);

CREATE INDEX idx_payroll_runs_month_status ON public.payroll_runs(month_year DESC, status);

CREATE TRIGGER trg_payroll_runs_updated_at
  BEFORE UPDATE ON public.payroll_runs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_runs ENABLE ROW LEVEL SECURITY;

-- RLS: employees
CREATE POLICY "employees_select"
  ON public.employees FOR SELECT TO authenticated
  USING (
    private.has_permission('hr:read')
    OR profile_id = (SELECT auth.uid())
  );

CREATE POLICY "employees_insert"
  ON public.employees FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('hr:create'));

CREATE POLICY "employees_update"
  ON public.employees FOR UPDATE TO authenticated
  USING (private.has_permission('hr:update'))
  WITH CHECK (private.has_permission('hr:update'));

CREATE POLICY "employees_delete"
  ON public.employees FOR DELETE TO authenticated
  USING (private.has_permission('hr:delete'));

-- RLS: staff_attendance
CREATE POLICY "staff_attendance_select"
  ON public.staff_attendance FOR SELECT TO authenticated
  USING (
    private.has_permission('hr:read')
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = staff_attendance.employee_id AND e.profile_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "staff_attendance_insert"
  ON public.staff_attendance FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('hr:update'));

CREATE POLICY "staff_attendance_update"
  ON public.staff_attendance FOR UPDATE TO authenticated
  USING (private.has_permission('hr:update'))
  WITH CHECK (private.has_permission('hr:update'));

CREATE POLICY "staff_attendance_delete"
  ON public.staff_attendance FOR DELETE TO authenticated
  USING (private.has_permission('hr:delete'));

-- RLS: leave_requests
CREATE POLICY "leave_requests_select"
  ON public.leave_requests FOR SELECT TO authenticated
  USING (
    private.has_permission('hr:read')
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = leave_requests.employee_id AND e.profile_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "leave_requests_insert_self_or_hr"
  ON public.leave_requests FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('hr:create')
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = leave_requests.employee_id AND e.profile_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "leave_requests_update_hr_or_cancel_own"
  ON public.leave_requests FOR UPDATE TO authenticated
  USING (
    private.has_permission('hr:approve')
    OR (
      status = 'pending'
      AND EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.id = leave_requests.employee_id AND e.profile_id = (SELECT auth.uid())
      )
    )
  )
  WITH CHECK (
    private.has_permission('hr:approve')
    OR (
      status IN ('pending', 'cancelled')
      AND EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.id = leave_requests.employee_id AND e.profile_id = (SELECT auth.uid())
      )
    )
  );

-- RLS: payroll_runs
CREATE POLICY "payroll_runs_select"
  ON public.payroll_runs FOR SELECT TO authenticated
  USING (
    private.has_permission('hr:payroll_read')
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = payroll_runs.employee_id AND e.profile_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "payroll_runs_insert"
  ON public.payroll_runs FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('hr:payroll_manage'));

CREATE POLICY "payroll_runs_update"
  ON public.payroll_runs FOR UPDATE TO authenticated
  USING (private.has_permission('hr:payroll_manage'))
  WITH CHECK (private.has_permission('hr:payroll_manage'));

CREATE POLICY "payroll_runs_delete"
  ON public.payroll_runs FOR DELETE TO authenticated
  USING (private.has_permission('hr:delete'));
