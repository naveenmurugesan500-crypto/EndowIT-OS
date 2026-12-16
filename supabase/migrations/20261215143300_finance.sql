-- Migration 0004: Finance and Accounting (Invoices, Payments, Expenses)

-- 1. Invoices
CREATE TABLE public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  enrollment_id UUID REFERENCES public.enrollments(id) ON DELETE SET NULL,
  issue_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  due_date DATE NOT NULL,
  subtotal_inr NUMERIC(12, 2) NOT NULL CHECK (subtotal_inr >= 0),
  tax_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_inr >= 0),
  total_inr NUMERIC(12, 2) GENERATED ALWAYS AS (subtotal_inr + tax_inr) STORED,
  paid_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_inr >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('draft', 'pending', 'partially_paid', 'paid', 'overdue', 'void')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (due_date >= issue_date)
);

CREATE INDEX idx_invoices_student_id ON public.invoices(student_id);
CREATE INDEX idx_invoices_enrollment_id ON public.invoices(enrollment_id);
CREATE INDEX idx_invoices_status_due ON public.invoices(status, due_date);

CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Payments
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  receipt_number TEXT NOT NULL UNIQUE,
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  payment_date TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  method TEXT NOT NULL CHECK (method IN ('upi', 'bank_transfer', 'card', 'cash', 'cheque', 'online_gateway')),
  reference_no TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'pending', 'reversed', 'failed')),
  notes TEXT,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_payments_invoice_id ON public.payments(invoice_id);
CREATE INDEX idx_payments_payment_date ON public.payments(payment_date DESC);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Expenses
CREATE TABLE public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (category IN ('rent', 'utilities', 'marketing', 'salaries', 'software', 'equipment', 'trainers', 'office_supplies', 'travel', 'other')),
  vendor_name TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  expense_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('upi', 'bank_transfer', 'card', 'cash', 'cheque')),
  receipt_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_expenses_date_category ON public.expenses(expense_date DESC, category);
CREATE INDEX idx_expenses_status ON public.expenses(status);

CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

-- RLS: invoices
CREATE POLICY "invoices_select"
  ON public.invoices FOR SELECT TO authenticated
  USING (private.has_permission('finance:read'));

CREATE POLICY "invoices_insert"
  ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('finance:create'));

CREATE POLICY "invoices_update"
  ON public.invoices FOR UPDATE TO authenticated
  USING (private.has_permission('finance:update'))
  WITH CHECK (private.has_permission('finance:update'));

CREATE POLICY "invoices_delete"
  ON public.invoices FOR DELETE TO authenticated
  USING (private.has_permission('finance:delete'));

-- RLS: payments
CREATE POLICY "payments_select"
  ON public.payments FOR SELECT TO authenticated
  USING (private.has_permission('finance:read'));

CREATE POLICY "payments_insert"
  ON public.payments FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('finance:create'));

CREATE POLICY "payments_update"
  ON public.payments FOR UPDATE TO authenticated
  USING (private.has_permission('finance:update'))
  WITH CHECK (private.has_permission('finance:update'));

CREATE POLICY "payments_delete"
  ON public.payments FOR DELETE TO authenticated
  USING (private.has_permission('finance:delete'));

-- RLS: expenses
CREATE POLICY "expenses_select"
  ON public.expenses FOR SELECT TO authenticated
  USING (
    private.has_permission('finance:read')
    OR recorded_by = (SELECT auth.uid())
  );

CREATE POLICY "expenses_insert"
  ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('finance:create'));

CREATE POLICY "expenses_update"
  ON public.expenses FOR UPDATE TO authenticated
  USING (private.has_permission('finance:update') OR private.has_permission('finance:approve'))
  WITH CHECK (private.has_permission('finance:update') OR private.has_permission('finance:approve'));

CREATE POLICY "expenses_delete"
  ON public.expenses FOR DELETE TO authenticated
  USING (private.has_permission('finance:delete'));
