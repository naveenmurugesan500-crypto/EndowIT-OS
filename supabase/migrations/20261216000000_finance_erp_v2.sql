-- Migration 0012 (Milestone 4): Complete Double-Entry Finance & Accounting ERP
-- Forward-only migration integrating with Students, Enrollments, Courses, Branches, Invoices, Payments & Expenses.
-- Features: Chart of Accounts, Immutable Double-Entry Journals with Deferrable Commit Balance Check,
-- Open Financial Period Locking, Student Tuition Invoicing (Double-Revenue Lock), Partial & Multi-Invoice
-- Payment Allocations, Credit Notes, Refunds, Vendors & Accounts Payable, GST (SAC 999293 / CGST+SGST / IGST + ITC),
-- Bank/Cash Reconciliation, Reporting Views (SECURITY INVOKER), and Branch-Scoped Finance RLS.

-- 1. Extend Branches with GST & Place of Supply Metadata
ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS gstin TEXT,
  ADD COLUMN IF NOT EXISTS state_code TEXT NOT NULL DEFAULT '29',
  ADD COLUMN IF NOT EXISTS state_name TEXT NOT NULL DEFAULT 'Karnataka',
  ADD COLUMN IF NOT EXISTS default_sac_code TEXT NOT NULL DEFAULT '999293';

ALTER TABLE public.branches
  DROP CONSTRAINT IF EXISTS branches_gstin_check;

ALTER TABLE public.branches
  ADD CONSTRAINT branches_gstin_check
    CHECK (gstin IS NULL OR gstin ~* '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');

-- 2. Sequential Document Number Generators (IST Year)
CREATE SEQUENCE IF NOT EXISTS public.journal_entry_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.invoice_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.receipt_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.credit_note_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.refund_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.vendor_code_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.vendor_bill_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.vendor_payment_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.expense_number_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_finance_doc_number(prefix TEXT, seq_name TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT prefix || '-' || to_char(timezone('Asia/Kolkata', now()), 'YYYY') || '-' ||
         lpad(nextval(seq_name)::text, 4, '0');
$$;

-- 3. Financial Periods Management
CREATE TABLE public.financial_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'locked')),
  closed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at TIMESTAMPTZ,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date >= start_date)
);

CREATE TRIGGER trg_financial_periods_updated_at
  BEFORE UPDATE ON public.financial_periods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION private.check_financial_period_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.financial_periods fp
    WHERE fp.id <> NEW.id
      AND fp.start_date <= NEW.end_date
      AND fp.end_date >= NEW.start_date
  ) THEN
    RAISE EXCEPTION 'Financial period dates overlap an existing period';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_financial_periods_overlap
  BEFORE INSERT OR UPDATE ON public.financial_periods
  FOR EACH ROW EXECUTE FUNCTION private.check_financial_period_overlap();

-- Seed active Indian Financial Year (FY 2026-27)
INSERT INTO public.financial_periods (code, name, start_date, end_date, status) VALUES
  ('FY2026-27', 'FY 2026-27 (Apr 2026 - Mar 2027)', '2026-04-01', '2027-03-31', 'open')
ON CONFLICT (code) DO NOTHING;

-- 4. Chart of Accounts (COA)
CREATE TABLE public.chart_of_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('asset', 'liability', 'equity', 'income', 'expense')),
  sub_type TEXT,
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
  parent_id UUID REFERENCES public.chart_of_accounts(id) ON DELETE RESTRICT,
  description TEXT,
  is_group BOOLEAN NOT NULL DEFAULT false,
  is_system BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_coa_type_active ON public.chart_of_accounts(account_type, is_active);

CREATE TRIGGER trg_coa_updated_at
  BEFORE UPDATE ON public.chart_of_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION private.coa_protect_system()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system THEN
      RAISE EXCEPTION 'System Chart of Accounts entry (%) cannot be deleted', OLD.code;
    END IF;
    IF EXISTS (SELECT 1 FROM public.journal_lines jl WHERE jl.account_id = OLD.id LIMIT 1) THEN
      RAISE EXCEPTION 'Cannot delete account (%) with posted ledger activity', OLD.code;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.is_system AND (NEW.code <> OLD.code OR NEW.account_type <> OLD.account_type OR NEW.normal_balance <> OLD.normal_balance) THEN
    RAISE EXCEPTION 'Core system account code/type/normal side (%) cannot be altered', OLD.code;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_coa_protect_system
  BEFORE UPDATE OR DELETE ON public.chart_of_accounts
  FOR EACH ROW EXECUTE FUNCTION private.coa_protect_system();

CREATE OR REPLACE FUNCTION private.coa_id(acct_code TEXT)
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT id FROM public.chart_of_accounts WHERE code = acct_code LIMIT 1;
$$;

-- Seed Standard Indian Academy Chart of Accounts
INSERT INTO public.chart_of_accounts (code, name, account_type, sub_type, normal_balance, is_group, is_system, description) VALUES
  ('1000', 'Assets', 'asset', 'root', 'debit', true, true, 'Root asset group'),
  ('1010', 'Cash in Hand', 'asset', 'cash', 'debit', false, true, 'Branch cash drawers'),
  ('1100', 'Primary Current Bank Account', 'asset', 'bank', 'debit', false, true, 'Operating bank account'),
  ('1110', 'Payment Gateway Clearing (UPI/Cards)', 'asset', 'bank', 'debit', false, true, 'UPI and payment gateway receipts'),
  ('1200', 'Accounts Receivable - Student Fees', 'asset', 'receivable', 'debit', false, true, 'Tuition and fee receivable control'),
  ('1310', 'GST Input Credit - CGST', 'asset', 'tax_credit', 'debit', false, true, 'Eligible CGST input tax credit'),
  ('1320', 'GST Input Credit - SGST', 'asset', 'tax_credit', 'debit', false, true, 'Eligible SGST input tax credit'),
  ('1330', 'GST Input Credit - IGST', 'asset', 'tax_credit', 'debit', false, true, 'Eligible IGST input tax credit'),
  ('1400', 'Prepaid Expenses & Deposits', 'asset', 'current_asset', 'debit', false, true, 'Security deposits and prepaid vendors'),
  ('2000', 'Liabilities', 'liability', 'root', 'credit', true, true, 'Root liability group'),
  ('2010', 'Accounts Payable - Vendors', 'liability', 'payable', 'credit', false, true, 'Unpaid supplier bills control'),
  ('2020', 'Student Fee Advances', 'liability', 'advance', 'credit', false, true, 'Unallocated student advance receipts'),
  ('2110', 'GST Output Payable - CGST', 'liability', 'tax_payable', 'credit', false, true, 'Intra-state CGST output liability'),
  ('2120', 'GST Output Payable - SGST', 'liability', 'tax_payable', 'credit', false, true, 'Intra-state SGST output liability'),
  ('2130', 'GST Output Payable - IGST', 'liability', 'tax_payable', 'credit', false, true, 'Inter-state IGST output liability'),
  ('2200', 'Accrued Salaries & Statutory Payables', 'liability', 'payroll_payable', 'credit', false, true, 'Payroll & TDS/PF accrual anchor'),
  ('3000', 'Equity', 'equity', 'root', 'credit', true, true, 'Root equity group'),
  ('3100', 'Owner Capital & Retained Surplus', 'equity', 'capital', 'credit', false, true, 'Academy equity reserves'),
  ('3900', 'Opening Balance Equity', 'equity', 'opening', 'credit', false, true, 'Opening balances offset account'),
  ('4000', 'Income', 'income', 'root', 'credit', true, true, 'Root revenue group'),
  ('4100', 'Course Tuition Revenue', 'income', 'tuition', 'credit', false, true, 'Recognized student course tuition net of GST'),
  ('4110', 'Workshop, Exam & Certificate Fees', 'income', 'misc_income', 'credit', false, true, 'Non-tuition academic fee revenue'),
  ('4200', 'Credit Notes & Fee Waivers (Contra)', 'income', 'contra_revenue', 'debit', false, true, 'Credit note reductions against tuition revenue'),
  ('5000', 'Expenses', 'expense', 'root', 'debit', true, true, 'Root expense group'),
  ('5100', 'Faculty & Trainer Payouts', 'expense', 'direct_expense', 'debit', false, true, 'Instructor & visiting faculty costs'),
  ('5200', 'Staff Salaries & Payroll', 'expense', 'payroll', 'debit', false, true, 'Employee payroll expenses'),
  ('5300', 'Campus Rent & Facility', 'expense', 'operating', 'debit', false, true, 'Campus lease, power & maintenance'),
  ('5400', 'Marketing & Ad Spend', 'expense', 'marketing', 'debit', false, true, 'Meta Ads, Google Ads & lead campaigns'),
  ('5500', 'Software & Cloud Subscriptions', 'expense', 'operating', 'debit', false, true, 'SaaS, cloud hosting & licenses'),
  ('5600', 'Utilities & Office Supplies', 'expense', 'operating', 'debit', false, true, 'Broadband, electricity & stationery'),
  ('5700', 'Travel & General Expense', 'expense', 'operating', 'debit', false, true, 'Travel and miscellaneous academy costs')
ON CONFLICT (code) DO NOTHING;

-- 5. Bank & Cash Accounts
CREATE TABLE public.bank_cash_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  gl_account_id UUID NOT NULL REFERENCES public.chart_of_accounts(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  account_kind TEXT NOT NULL CHECK (account_kind IN ('cash', 'bank', 'payment_gateway')),
  bank_name TEXT,
  account_number_masked TEXT,
  ifsc_code TEXT,
  opening_balance_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  current_balance_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (branch_id, name)
);

CREATE INDEX idx_bank_cash_branch ON public.bank_cash_accounts(branch_id, is_active);

CREATE TRIGGER trg_bank_cash_updated_at
  BEFORE UPDATE ON public.bank_cash_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.bank_cash_accounts (branch_id, gl_account_id, name, account_kind, bank_name)
SELECT
  b.id,
  coa.id,
  acc.name,
  acc.kind,
  acc.bank_name
FROM public.branches b
CROSS JOIN (
  VALUES
    ('1010', 'Main Campus Cash Counter', 'cash', 'Petty Cash Drawer'),
    ('1100', 'Main Campus Operating Bank', 'bank', 'HDFC Bank'),
    ('1110', 'UPI & Gateway Settlement Account', 'payment_gateway', 'Razorpay / UPI')
) AS acc(code, name, kind, bank_name)
JOIN public.chart_of_accounts coa ON coa.code = acc.code
WHERE b.code = 'MAIN'
ON CONFLICT (branch_id, name) DO NOTHING;

-- 6. Vendors (Accounts Payable)
CREATE TABLE public.vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  vendor_code TEXT NOT NULL UNIQUE DEFAULT ('VND-' || lpad(nextval('public.vendor_code_seq')::text, 4, '0')),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'other' CHECK (category IN ('rent', 'utilities', 'marketing', 'software', 'equipment', 'trainers', 'office_supplies', 'travel', 'other')),
  gstin TEXT CHECK (gstin IS NULL OR gstin ~* '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  state_code TEXT NOT NULL DEFAULT '29',
  state_name TEXT NOT NULL DEFAULT 'Karnataka',
  email TEXT,
  phone TEXT,
  address TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (branch_id, name)
);

CREATE INDEX idx_vendors_branch ON public.vendors(branch_id, is_active);

CREATE TRIGGER trg_vendors_updated_at
  BEFORE UPDATE ON public.vendors
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Double-Entry Journal Entries & Immutable Lines
CREATE TABLE public.journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_number TEXT NOT NULL UNIQUE DEFAULT public.generate_finance_doc_number('JV', 'public.journal_entry_seq'),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  period_id UUID REFERENCES public.financial_periods(id) ON DELETE RESTRICT,
  entry_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  description TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'manual' CHECK (
    source_type IN (
      'manual', 'opening_balance', 'invoice', 'payment', 'credit_note', 'refund',
      'expense', 'vendor_bill', 'vendor_payment', 'transfer', 'reversal'
    )
  ),
  source_id UUID,
  reference_no TEXT,
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted', 'reversed')),
  reversed_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  reversed_by_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  posted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  posted_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_journal_entries_branch_date ON public.journal_entries(branch_id, entry_date DESC);
CREATE INDEX idx_journal_entries_source ON public.journal_entries(source_type, source_id);

CREATE TABLE public.journal_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_entry_id UUID NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL CHECK (line_no > 0),
  account_id UUID NOT NULL REFERENCES public.chart_of_accounts(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  debit_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (debit_inr >= 0),
  credit_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (credit_inr >= 0),
  description TEXT,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (journal_entry_id, line_no),
  CHECK ((debit_inr > 0 AND credit_inr = 0) OR (credit_inr > 0 AND debit_inr = 0))
);

CREATE INDEX idx_journal_lines_account ON public.journal_lines(account_id, journal_entry_id);
CREATE INDEX idx_journal_lines_student ON public.journal_lines(student_id) WHERE student_id IS NOT NULL;
CREATE INDEX idx_journal_lines_vendor ON public.journal_lines(vendor_id) WHERE vendor_id IS NOT NULL;

-- Verify entry_date belongs to an OPEN financial period before posting
CREATE OR REPLACE FUNCTION private.journal_entries_verify_period()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_period RECORD;
BEGIN
  SELECT id, status INTO v_period
  FROM public.financial_periods
  WHERE NEW.entry_date BETWEEN start_date AND end_date
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No financial period configured for date %', NEW.entry_date;
  END IF;

  IF NEW.status = 'posted' AND v_period.status <> 'open' THEN
    RAISE EXCEPTION 'Financial period for % is %, posting blocked', NEW.entry_date, v_period.status;
  END IF;

  NEW.period_id := v_period.id;

  IF NEW.status = 'posted' AND NEW.posted_at IS NULL THEN
    NEW.posted_at := timezone('utc', now());
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_journal_entries_verify_period
  BEFORE INSERT OR UPDATE ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION private.journal_entries_verify_period();

-- Strict Immutability: block UPDATE / DELETE of posted or reversed journal entries (except posted->reversed link)
CREATE OR REPLACE FUNCTION private.journal_entries_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('posted', 'reversed') THEN
      RAISE EXCEPTION 'Posted or reversed journal entry (%) is immutable and cannot be deleted; post a reversal instead', OLD.entry_number;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.status = 'reversed' THEN
    RAISE EXCEPTION 'Reversed journal entry (%) cannot be modified', OLD.entry_number;
  END IF;

  IF OLD.status = 'posted' THEN
    IF NEW.status = 'reversed'
       AND OLD.reversed_by_entry_id IS NULL
       AND NEW.reversed_by_entry_id IS NOT NULL
       AND NEW.branch_id = OLD.branch_id
       AND NEW.entry_date = OLD.entry_date
       AND NEW.source_type = OLD.source_type THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Posted journal entry (%) is immutable and cannot be edited; post a reversal entry', OLD.entry_number;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_journal_entries_immutable
  BEFORE UPDATE OR DELETE ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION private.journal_entries_immutable();

-- Strict Immutability on journal_lines once parent entry is posted/reversed
CREATE OR REPLACE FUNCTION private.journal_lines_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_status TEXT;
BEGIN
  SELECT status INTO v_status
  FROM public.journal_entries
  WHERE id = COALESCE(OLD.journal_entry_id, NEW.journal_entry_id);

  IF v_status IN ('posted', 'reversed') THEN
    RAISE EXCEPTION 'Lines of a posted or reversed journal entry cannot be modified or deleted';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_journal_lines_immutable
  BEFORE UPDATE OR DELETE ON public.journal_lines
  FOR EACH ROW EXECUTE FUNCTION private.journal_lines_immutable();

-- Deferrable Commit Constraint Trigger enforcing Debit = Credit > 0 on all posted entries
CREATE OR REPLACE FUNCTION private.verify_posted_journal_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_entry_id UUID;
  v_entry RECORD;
  v_sums RECORD;
BEGIN
  v_entry_id := CASE
    WHEN TG_TABLE_NAME = 'journal_entries' THEN COALESCE(NEW.id, OLD.id)
    ELSE COALESCE(NEW.journal_entry_id, OLD.journal_entry_id)
  END;

  SELECT id, status, entry_number INTO v_entry
  FROM public.journal_entries
  WHERE id = v_entry_id;

  IF NOT FOUND OR v_entry.status <> 'posted' THEN
    RETURN NULL;
  END IF;

  SELECT
    COUNT(*)::int AS line_count,
    COALESCE(SUM(debit_inr), 0) AS total_debit,
    COALESCE(SUM(credit_inr), 0) AS total_credit
  INTO v_sums
  FROM public.journal_lines
  WHERE journal_entry_id = v_entry_id;

  IF v_sums.line_count < 2 THEN
    RAISE EXCEPTION 'Journal entry % must have at least 2 balanced lines before posting', v_entry.entry_number;
  END IF;

  IF v_sums.total_debit <= 0 OR v_sums.total_debit <> v_sums.total_credit THEN
    RAISE EXCEPTION 'Unbalanced journal entry %: debit (%) <> credit (%)', v_entry.entry_number, v_sums.total_debit, v_sums.total_credit;
  END IF;

  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER trg_journal_entry_balance
  AFTER INSERT OR UPDATE ON public.journal_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.verify_posted_journal_balance();

CREATE CONSTRAINT TRIGGER trg_journal_line_balance
  AFTER INSERT OR UPDATE OR DELETE ON public.journal_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.verify_posted_journal_balance();

-- 8. Extend Invoices, Add Invoice Items & Credit Notes
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS invoice_type TEXT NOT NULL DEFAULT 'tuition',
  ADD COLUMN IF NOT EXISTS sac_code TEXT NOT NULL DEFAULT '999293',
  ADD COLUMN IF NOT EXISTS tax_mode TEXT NOT NULL DEFAULT 'inclusive',
  ADD COLUMN IF NOT EXISTS gst_type TEXT NOT NULL DEFAULT 'intra_state',
  ADD COLUMN IF NOT EXISTS tax_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 18.00,
  ADD COLUMN IF NOT EXISTS cgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS igst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credited_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS place_of_supply_state TEXT DEFAULT 'Karnataka',
  ADD COLUMN IF NOT EXISTS student_gstin TEXT,
  ADD COLUMN IF NOT EXISTS journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS void_reason TEXT,
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ;

ALTER TABLE public.invoices
  DROP CONSTRAINT IF EXISTS invoices_invoice_type_check,
  DROP CONSTRAINT IF EXISTS invoices_tax_mode_check,
  DROP CONSTRAINT IF EXISTS invoices_gst_type_check;

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_invoice_type_check CHECK (invoice_type IN ('tuition', 'misc')),
  ADD CONSTRAINT invoices_tax_mode_check CHECK (tax_mode IN ('inclusive', 'exclusive', 'exempt')),
  ADD CONSTRAINT invoices_gst_type_check CHECK (gst_type IN ('intra_state', 'inter_state', 'exempt')),
  ADD COLUMN IF NOT EXISTS balance_inr NUMERIC(12, 2)
    GENERATED ALWAYS AS (GREATEST((subtotal_inr + tax_inr) - paid_inr - credited_inr, 0)) STORED;

-- Enforce at most ONE active (non-void) primary tuition invoice per enrollment
CREATE UNIQUE INDEX IF NOT EXISTS uq_invoices_primary_enrollment
  ON public.invoices(enrollment_id)
  WHERE enrollment_id IS NOT NULL AND invoice_type = 'tuition' AND status <> 'void';

CREATE INDEX IF NOT EXISTS idx_invoices_branch ON public.invoices(branch_id, issue_date DESC);

CREATE TABLE public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  sac_code TEXT NOT NULL DEFAULT '999293',
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_inr NUMERIC(12, 2) NOT NULL CHECK (unit_price_inr >= 0),
  discount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_inr >= 0),
  taxable_inr NUMERIC(12, 2) NOT NULL CHECK (taxable_inr >= 0),
  tax_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 18.00 CHECK (tax_rate_pct >= 0),
  tax_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_inr >= 0),
  line_total_inr NUMERIC(12, 2) NOT NULL CHECK (line_total_inr >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_invoice_items_invoice ON public.invoice_items(invoice_id);

CREATE TABLE public.credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credit_note_number TEXT NOT NULL UNIQUE DEFAULT public.generate_finance_doc_number('CN', 'public.credit_note_seq'),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  issue_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  subtotal_inr NUMERIC(12, 2) NOT NULL CHECK (subtotal_inr >= 0),
  cgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cgst_inr >= 0),
  sgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (sgst_inr >= 0),
  igst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (igst_inr >= 0),
  tax_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_inr >= 0),
  total_inr NUMERIC(12, 2) GENERATED ALWAYS AS (subtotal_inr + tax_inr) STORED,
  reason TEXT NOT NULL,
  journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_credit_notes_branch ON public.credit_notes(branch_id, issue_date DESC);

-- 9. Extend Payments, Add Allocations & Student Refunds
ALTER TABLE public.payments
  ALTER COLUMN invoice_id DROP NOT NULL;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS student_id UUID REFERENCES public.students(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES public.bank_cash_accounts(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS allocated_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (allocated_inr >= 0),
  ADD COLUMN IF NOT EXISTS refunded_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (refunded_inr >= 0),
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT;

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS unallocated_inr NUMERIC(12, 2)
    GENERATED ALWAYS AS (GREATEST(amount_inr - allocated_inr - refunded_inr, 0)) STORED;

CREATE INDEX IF NOT EXISTS idx_payments_branch ON public.payments(branch_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_payments_student ON public.payments(student_id);

CREATE TABLE public.payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE RESTRICT,
  allocated_inr NUMERIC(12, 2) NOT NULL CHECK (allocated_inr > 0),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (payment_id, invoice_id)
);

CREATE INDEX idx_payment_allocations_invoice ON public.payment_allocations(invoice_id);

CREATE TABLE public.student_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_number TEXT NOT NULL UNIQUE DEFAULT public.generate_finance_doc_number('RFD', 'public.refund_number_seq'),
  payment_id UUID NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  bank_account_id UUID NOT NULL REFERENCES public.bank_cash_accounts(id) ON DELETE RESTRICT,
  refund_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  method TEXT NOT NULL CHECK (method IN ('upi', 'bank_transfer', 'card', 'cash', 'cheque', 'online_gateway')),
  reference_no TEXT,
  reason TEXT NOT NULL,
  journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_student_refunds_branch ON public.student_refunds(branch_id, refund_date DESC);

-- 10. Vendor Bills (Accounts Payable), Vendor Payments, Expenses ITC & Bank Transactions
CREATE TABLE public.vendor_bills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_number TEXT NOT NULL UNIQUE DEFAULT public.generate_finance_doc_number('BILL', 'public.vendor_bill_seq'),
  vendor_invoice_ref TEXT,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  vendor_id UUID NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  expense_account_id UUID NOT NULL REFERENCES public.chart_of_accounts(id) ON DELETE RESTRICT,
  bill_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  due_date DATE NOT NULL,
  gst_type TEXT NOT NULL DEFAULT 'exempt' CHECK (gst_type IN ('intra_state', 'inter_state', 'exempt')),
  tax_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (tax_rate_pct >= 0),
  subtotal_inr NUMERIC(12, 2) NOT NULL CHECK (subtotal_inr >= 0),
  cgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cgst_inr >= 0),
  sgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (sgst_inr >= 0),
  igst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (igst_inr >= 0),
  tax_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_inr >= 0),
  total_inr NUMERIC(12, 2) GENERATED ALWAYS AS (subtotal_inr + tax_inr) STORED,
  paid_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_inr >= 0),
  balance_inr NUMERIC(12, 2) GENERATED ALWAYS AS (GREATEST((subtotal_inr + tax_inr) - paid_inr, 0)) STORED,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partially_paid', 'paid', 'overdue', 'void')),
  notes TEXT,
  journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (due_date >= bill_date)
);

CREATE INDEX idx_vendor_bills_branch_status ON public.vendor_bills(branch_id, status, due_date);

CREATE TRIGGER trg_vendor_bills_updated_at
  BEFORE UPDATE ON public.vendor_bills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.vendor_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_number TEXT NOT NULL UNIQUE DEFAULT public.generate_finance_doc_number('VPAY', 'public.vendor_payment_seq'),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  vendor_id UUID NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  vendor_bill_id UUID NOT NULL REFERENCES public.vendor_bills(id) ON DELETE RESTRICT,
  bank_account_id UUID NOT NULL REFERENCES public.bank_cash_accounts(id) ON DELETE RESTRICT,
  payment_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  method TEXT NOT NULL CHECK (method IN ('upi', 'bank_transfer', 'card', 'cash', 'cheque')),
  reference_no TEXT,
  notes TEXT,
  journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_vendor_payments_branch ON public.vendor_payments(branch_id, payment_date DESC);

ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS expense_number TEXT UNIQUE DEFAULT public.generate_finance_doc_number('EXP', 'public.expense_number_seq'),
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS expense_account_id UUID REFERENCES public.chart_of_accounts(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES public.bank_cash_accounts(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS gst_type TEXT NOT NULL DEFAULT 'exempt' CHECK (gst_type IN ('intra_state', 'inter_state', 'exempt')),
  ADD COLUMN IF NOT EXISTS tax_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (tax_rate_pct >= 0),
  ADD COLUMN IF NOT EXISTS cgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cgst_inr >= 0),
  ADD COLUMN IF NOT EXISTS sgst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (sgst_inr >= 0),
  ADD COLUMN IF NOT EXISTS igst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (igst_inr >= 0),
  ADD COLUMN IF NOT EXISTS tax_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_inr >= 0),
  ADD COLUMN IF NOT EXISTS journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_expenses_branch ON public.expenses(branch_id, expense_date DESC);

CREATE TABLE public.bank_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  bank_account_id UUID NOT NULL REFERENCES public.bank_cash_accounts(id) ON DELETE RESTRICT,
  tx_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('receipt', 'refund', 'expense', 'vendor_payment', 'transfer_in', 'transfer_out', 'opening', 'adjustment')),
  direction TEXT NOT NULL CHECK (direction IN ('inflow', 'outflow')),
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  description TEXT NOT NULL,
  reference_no TEXT,
  source_type TEXT,
  source_id UUID,
  journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE RESTRICT,
  is_reconciled BOOLEAN NOT NULL DEFAULT false,
  statement_date DATE,
  reconciled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reconciled_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_bank_tx_account_rec ON public.bank_transactions(bank_account_id, is_reconciled, tx_date DESC);

-- 11. Security Invoker Accounting & Reconciliation Views
CREATE OR REPLACE VIEW public.general_ledger_v
WITH (security_invoker = true) AS
SELECT
  jl.id AS line_id,
  je.id AS journal_entry_id,
  je.entry_number,
  je.entry_date,
  je.branch_id,
  b.code AS branch_code,
  b.name AS branch_name,
  je.source_type,
  je.source_id,
  je.reference_no,
  je.description AS entry_description,
  jl.description AS line_description,
  jl.line_no,
  coa.id AS account_id,
  coa.code AS account_code,
  coa.name AS account_name,
  coa.account_type,
  coa.normal_balance,
  jl.debit_inr,
  jl.credit_inr,
  jl.student_id,
  s.student_code,
  s.full_name AS student_name,
  jl.vendor_id,
  v.name AS vendor_name,
  je.status AS entry_status,
  je.posted_at
FROM public.journal_lines jl
JOIN public.journal_entries je ON je.id = jl.journal_entry_id
JOIN public.chart_of_accounts coa ON coa.id = jl.account_id
JOIN public.branches b ON b.id = je.branch_id
LEFT JOIN public.students s ON s.id = jl.student_id
LEFT JOIN public.vendors v ON v.id = jl.vendor_id
WHERE je.status IN ('posted', 'reversed');

CREATE OR REPLACE VIEW public.trial_balance_v
WITH (security_invoker = true) AS
SELECT
  coa.id AS account_id,
  coa.code AS account_code,
  coa.name AS account_name,
  coa.account_type,
  coa.normal_balance,
  coa.is_group,
  COALESCE(SUM(posted.debit_inr), 0)::numeric(14, 2) AS total_debit_inr,
  COALESCE(SUM(posted.credit_inr), 0)::numeric(14, 2) AS total_credit_inr,
  CASE
    WHEN coa.normal_balance = 'debit'
      THEN (COALESCE(SUM(posted.debit_inr), 0) - COALESCE(SUM(posted.credit_inr), 0))::numeric(14, 2)
    ELSE (COALESCE(SUM(posted.credit_inr), 0) - COALESCE(SUM(posted.debit_inr), 0))::numeric(14, 2)
  END AS net_balance_inr
FROM public.chart_of_accounts coa
LEFT JOIN (
  SELECT jl.account_id, jl.debit_inr, jl.credit_inr
  FROM public.journal_lines jl
  JOIN public.journal_entries je ON je.id = jl.journal_entry_id
  WHERE je.status IN ('posted', 'reversed')
) posted ON posted.account_id = coa.id
GROUP BY coa.id, coa.code, coa.name, coa.account_type, coa.normal_balance, coa.is_group
ORDER BY coa.code;

CREATE OR REPLACE VIEW public.gst_summary_v
WITH (security_invoker = true) AS
SELECT
  b.id AS branch_id,
  b.code AS branch_code,
  b.name AS branch_name,
  b.gstin AS branch_gstin,
  b.state_code,
  b.state_name,
  COALESCE(inv.output_taxable_inr, 0)::numeric(14, 2) - COALESCE(cn.cn_taxable_inr, 0)::numeric(14, 2) AS net_taxable_sales_inr,
  COALESCE(inv.output_cgst_inr, 0)::numeric(14, 2) - COALESCE(cn.cn_cgst_inr, 0)::numeric(14, 2) AS output_cgst_inr,
  COALESCE(inv.output_sgst_inr, 0)::numeric(14, 2) - COALESCE(cn.cn_sgst_inr, 0)::numeric(14, 2) AS output_sgst_inr,
  COALESCE(inv.output_igst_inr, 0)::numeric(14, 2) - COALESCE(cn.cn_igst_inr, 0)::numeric(14, 2) AS output_igst_inr,
  COALESCE(itc.input_cgst_inr, 0)::numeric(14, 2) AS input_cgst_inr,
  COALESCE(itc.input_sgst_inr, 0)::numeric(14, 2) AS input_sgst_inr,
  COALESCE(itc.input_igst_inr, 0)::numeric(14, 2) AS input_igst_inr
FROM public.branches b
LEFT JOIN (
  SELECT
    branch_id,
    SUM(subtotal_inr) AS output_taxable_inr,
    SUM(cgst_inr) AS output_cgst_inr,
    SUM(sgst_inr) AS output_sgst_inr,
    SUM(igst_inr) AS output_igst_inr
  FROM public.invoices
  WHERE status NOT IN ('draft', 'void')
  GROUP BY branch_id
) inv ON inv.branch_id = b.id
LEFT JOIN (
  SELECT
    branch_id,
    SUM(subtotal_inr) AS cn_taxable_inr,
    SUM(cgst_inr) AS cn_cgst_inr,
    SUM(sgst_inr) AS cn_sgst_inr,
    SUM(igst_inr) AS cn_igst_inr
  FROM public.credit_notes
  GROUP BY branch_id
) cn ON cn.branch_id = b.id
LEFT JOIN (
  SELECT
    branch_id,
    SUM(cgst_inr) AS input_cgst_inr,
    SUM(sgst_inr) AS input_sgst_inr,
    SUM(igst_inr) AS input_igst_inr
  FROM (
    SELECT branch_id, cgst_inr, sgst_inr, igst_inr FROM public.vendor_bills WHERE status <> 'void'
    UNION ALL
    SELECT branch_id, cgst_inr, sgst_inr, igst_inr FROM public.expenses WHERE status IN ('approved', 'paid')
  ) all_in
  GROUP BY branch_id
) itc ON itc.branch_id = b.id;

CREATE OR REPLACE VIEW public.ar_aging_v
WITH (security_invoker = true) AS
SELECT
  i.id AS invoice_id,
  i.invoice_number,
  i.branch_id,
  b.code AS branch_code,
  i.student_id,
  s.student_code,
  s.full_name AS student_name,
  s.phone_normalized AS student_phone,
  i.enrollment_id,
  i.issue_date,
  i.due_date,
  i.total_inr,
  i.paid_inr,
  i.credited_inr,
  i.balance_inr,
  i.status,
  GREATEST(((timezone('Asia/Kolkata', now()))::date - i.due_date), 0)::integer AS days_past_due,
  CASE
    WHEN (timezone('Asia/Kolkata', now()))::date <= i.due_date THEN 'current'
    WHEN ((timezone('Asia/Kolkata', now()))::date - i.due_date) <= 30 THEN '1_30'
    WHEN ((timezone('Asia/Kolkata', now()))::date - i.due_date) <= 60 THEN '31_60'
    WHEN ((timezone('Asia/Kolkata', now()))::date - i.due_date) <= 90 THEN '61_90'
    ELSE 'over_90'
  END AS aging_bucket
FROM public.invoices i
JOIN public.students s ON s.id = i.student_id
LEFT JOIN public.branches b ON b.id = i.branch_id
WHERE i.status NOT IN ('draft', 'void', 'paid')
  AND i.balance_inr > 0;

CREATE OR REPLACE VIEW public.ap_aging_v
WITH (security_invoker = true) AS
SELECT
  vb.id AS bill_id,
  vb.bill_number,
  vb.vendor_invoice_ref,
  vb.branch_id,
  b.code AS branch_code,
  vb.vendor_id,
  v.vendor_code,
  v.name AS vendor_name,
  vb.bill_date,
  vb.due_date,
  vb.total_inr,
  vb.paid_inr,
  vb.balance_inr,
  vb.status,
  GREATEST(((timezone('Asia/Kolkata', now()))::date - vb.due_date), 0)::integer AS days_past_due
FROM public.vendor_bills vb
JOIN public.vendors v ON v.id = vb.vendor_id
JOIN public.branches b ON b.id = vb.branch_id
WHERE vb.status NOT IN ('void', 'paid')
  AND vb.balance_inr > 0;

-- 12. Granular Finance RBAC Permissions (Synchronized with matrix.ts)
INSERT INTO public.permissions (module, action, code, description) VALUES
  ('finance', 'accounts.view', 'finance.accounts.view', 'View Chart of Accounts and financial periods'),
  ('finance', 'accounts.manage', 'finance.accounts.manage', 'Create and manage Chart of Accounts'),
  ('finance', 'journals.view', 'finance.journals.view', 'View journal entries and general ledger'),
  ('finance', 'journals.post', 'finance.journals.post', 'Post manual and opening balance journal entries'),
  ('finance', 'journals.reverse', 'finance.journals.reverse', 'Post reversal journal entries'),
  ('finance', 'periods.manage', 'finance.periods.manage', 'Open, close, and lock financial periods'),
  ('finance', 'invoices.view', 'finance.invoices.view', 'View student invoices and credit notes'),
  ('finance', 'invoices.manage', 'finance.invoices.manage', 'Generate student invoices, void drafts, and issue credit notes'),
  ('finance', 'payments.view', 'finance.payments.view', 'View fee collections, receipts, and accounts receivable'),
  ('finance', 'payments.collect', 'finance.payments.collect', 'Record student fee payments and allocate to invoices'),
  ('finance', 'refunds.manage', 'finance.refunds.manage', 'Issue student fee refunds'),
  ('finance', 'payables.view', 'finance.payables.view', 'View vendors and accounts payable bills'),
  ('finance', 'payables.manage', 'finance.payables.manage', 'Manage vendors, bills, and vendor payouts'),
  ('finance', 'expenses.view', 'finance.expenses.view', 'View academy operating expenses'),
  ('finance', 'expenses.manage', 'finance.expenses.manage', 'Submit operating expenses'),
  ('finance', 'expenses.approve', 'finance.expenses.approve', 'Approve and post operating expenses'),
  ('finance', 'banking.view', 'finance.banking.view', 'View bank and cash accounts and transactions'),
  ('finance', 'banking.manage', 'finance.banking.manage', 'Manage bank accounts and cash transfers'),
  ('finance', 'banking.reconcile', 'finance.banking.reconcile', 'Reconcile bank statement transactions'),
  ('finance', 'gst.view', 'finance.gst.view', 'View GST tax summary and filings'),
  ('finance', 'gst.manage', 'finance.gst.manage', 'Configure branch GSTIN and tax defaults'),
  ('finance', 'reports.view', 'finance.reports.view', 'View Trial Balance, P&L, Balance Sheet, and AR/AP reports'),
  ('finance', 'reports.export', 'finance.reports.export', 'Export accounting reports and ledgers to CSV/Excel')
ON CONFLICT (code) DO NOTHING;

-- Grants: super_admin & admin
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code LIKE 'finance.%'
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;

-- Grants: accountant (full accounting & tax ERP capabilities)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code LIKE 'finance.%'
WHERE r.slug = 'accountant'
ON CONFLICT DO NOTHING;

-- Grants: team_manager (branch-scoped billing/collections view + expense management/approval + reports view)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'finance.invoices.view', 'finance.payments.view',
  'finance.expenses.view', 'finance.expenses.manage', 'finance.expenses.approve',
  'finance.banking.view', 'finance.reports.view'
)
WHERE r.slug = 'team_manager'
ON CONFLICT DO NOTHING;

-- Grants: counselor (branch-scoped student billing & fee collection + expense submission)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'finance.invoices.view', 'finance.invoices.manage',
  'finance.payments.view', 'finance.payments.collect',
  'finance.expenses.view', 'finance.expenses.manage'
)
WHERE r.slug = 'counselor'
ON CONFLICT DO NOTHING;

-- Grants: hr_manager (read-only finance reports for payroll integration)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN ('finance.reports.view', 'finance.expenses.view')
WHERE r.slug = 'hr_manager'
ON CONFLICT DO NOTHING;

-- 13. Branch-Isolated Finance RLS Policies
ALTER TABLE public.financial_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_cash_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_transactions ENABLE ROW LEVEL SECURITY;

-- financial_periods & chart_of_accounts (academy-wide configuration, finance permissions gated)
CREATE POLICY "financial_periods_select" ON public.financial_periods FOR SELECT TO authenticated
  USING (private.has_permission('finance.accounts.view') OR private.has_permission('finance.journals.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance:read'));
CREATE POLICY "financial_periods_manage" ON public.financial_periods FOR ALL TO authenticated
  USING (private.has_permission('finance.periods.manage'))
  WITH CHECK (private.has_permission('finance.periods.manage'));

CREATE POLICY "coa_select" ON public.chart_of_accounts FOR SELECT TO authenticated
  USING (private.has_permission('finance.accounts.view') OR private.has_permission('finance.journals.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance.payables.view') OR private.has_permission('finance:read'));
CREATE POLICY "coa_manage" ON public.chart_of_accounts FOR ALL TO authenticated
  USING (private.has_permission('finance.accounts.manage'))
  WITH CHECK (private.has_permission('finance.accounts.manage'));

-- bank_cash_accounts & bank_transactions
CREATE POLICY "bank_cash_select" ON public.bank_cash_accounts FOR SELECT TO authenticated
  USING ((private.has_permission('finance.banking.view') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance:read')) AND private.can_access_branch(branch_id));
CREATE POLICY "bank_cash_manage" ON public.bank_cash_accounts FOR ALL TO authenticated
  USING ((private.has_permission('finance.banking.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.journals.post')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('finance.banking.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.journals.post')) AND private.can_access_branch(branch_id));

CREATE POLICY "bank_tx_select" ON public.bank_transactions FOR SELECT TO authenticated
  USING ((private.has_permission('finance.banking.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance:read')) AND private.can_access_branch(branch_id));
CREATE POLICY "bank_tx_insert" ON public.bank_transactions FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.banking.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.journals.post')) AND private.can_access_branch(branch_id));
CREATE POLICY "bank_tx_reconcile" ON public.bank_transactions FOR UPDATE TO authenticated
  USING ((private.has_permission('finance.banking.reconcile') OR private.has_permission('finance.banking.manage')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('finance.banking.reconcile') OR private.has_permission('finance.banking.manage')) AND private.can_access_branch(branch_id));

-- journal_entries & journal_lines (branch-scoped; edits/deletes on posted blocked by trigger as well)
CREATE POLICY "journal_entries_select" ON public.journal_entries FOR SELECT TO authenticated
  USING ((private.has_permission('finance.journals.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance.gst.view')) AND private.can_access_branch(branch_id));
CREATE POLICY "journal_entries_insert" ON public.journal_entries FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.journals.post') OR private.has_permission('finance.journals.reverse') OR private.has_permission('finance.invoices.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.banking.manage')) AND private.can_access_branch(branch_id));
CREATE POLICY "journal_entries_update" ON public.journal_entries FOR UPDATE TO authenticated
  USING ((private.has_permission('finance.journals.post') OR private.has_permission('finance.journals.reverse')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('finance.journals.post') OR private.has_permission('finance.journals.reverse')) AND private.can_access_branch(branch_id));

CREATE POLICY "journal_lines_select" ON public.journal_lines FOR SELECT TO authenticated
  USING ((private.has_permission('finance.journals.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance.gst.view')) AND private.can_access_branch(branch_id));
CREATE POLICY "journal_lines_insert" ON public.journal_lines FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.journals.post') OR private.has_permission('finance.journals.reverse') OR private.has_permission('finance.invoices.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.payables.manage') OR private.has_permission('finance.expenses.approve') OR private.has_permission('finance.banking.manage')) AND private.can_access_branch(branch_id));

-- Upgrade RLS on invoices, payments, expenses to enforce branch isolation
DROP POLICY IF EXISTS "invoices_select" ON public.invoices;
DROP POLICY IF EXISTS "invoices_insert" ON public.invoices;
DROP POLICY IF EXISTS "invoices_update" ON public.invoices;
DROP POLICY IF EXISTS "invoices_delete" ON public.invoices;

CREATE POLICY "invoices_select" ON public.invoices FOR SELECT TO authenticated
  USING ((private.has_permission('finance.invoices.view') OR private.has_permission('finance.payments.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance:read')) AND private.can_access_branch(branch_id));
CREATE POLICY "invoices_insert" ON public.invoices FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.invoices.manage') OR private.has_permission('finance:create')) AND private.can_access_branch(branch_id));
CREATE POLICY "invoices_update" ON public.invoices FOR UPDATE TO authenticated
  USING ((private.has_permission('finance.invoices.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance:update')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('finance.invoices.manage') OR private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance:update')) AND private.can_access_branch(branch_id));
CREATE POLICY "invoices_delete" ON public.invoices FOR DELETE TO authenticated
  USING (private.has_permission('finance:delete') AND status = 'draft' AND private.can_access_branch(branch_id));

CREATE POLICY "invoice_items_select" ON public.invoice_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_items.invoice_id AND private.can_access_branch(i.branch_id)));
CREATE POLICY "invoice_items_insert" ON public.invoice_items FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.invoices.manage') OR private.has_permission('finance:create')) AND EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_items.invoice_id AND private.can_access_branch(i.branch_id)));

CREATE POLICY "credit_notes_select" ON public.credit_notes FOR SELECT TO authenticated
  USING ((private.has_permission('finance.invoices.view') OR private.has_permission('finance.gst.view') OR private.has_permission('finance.reports.view')) AND private.can_access_branch(branch_id));
CREATE POLICY "credit_notes_insert" ON public.credit_notes FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('finance.invoices.manage') AND private.can_access_branch(branch_id));

DROP POLICY IF EXISTS "payments_select" ON public.payments;
DROP POLICY IF EXISTS "payments_insert" ON public.payments;
DROP POLICY IF EXISTS "payments_update" ON public.payments;
DROP POLICY IF EXISTS "payments_delete" ON public.payments;

CREATE POLICY "payments_select" ON public.payments FOR SELECT TO authenticated
  USING ((private.has_permission('finance.payments.view') OR private.has_permission('finance.reports.view') OR private.has_permission('finance:read')) AND private.can_access_branch(branch_id));
CREATE POLICY "payments_insert" ON public.payments FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.payments.collect') OR private.has_permission('finance:create')) AND private.can_access_branch(branch_id));
CREATE POLICY "payments_update" ON public.payments FOR UPDATE TO authenticated
  USING ((private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance:update')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('finance.payments.collect') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance:update')) AND private.can_access_branch(branch_id));

CREATE POLICY "payment_allocations_select" ON public.payment_allocations FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_allocations.payment_id AND private.can_access_branch(p.branch_id)));
CREATE POLICY "payment_allocations_insert" ON public.payment_allocations FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('finance.payments.collect') AND EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_allocations.payment_id AND private.can_access_branch(p.branch_id)));
CREATE POLICY "payment_allocations_refund_adjust" ON public.payment_allocations FOR UPDATE TO authenticated
  USING (private.has_permission('finance.refunds.manage') AND EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_allocations.payment_id AND private.can_access_branch(p.branch_id)))
  WITH CHECK (private.has_permission('finance.refunds.manage') AND EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_allocations.payment_id AND private.can_access_branch(p.branch_id)));
CREATE POLICY "payment_allocations_refund_delete" ON public.payment_allocations FOR DELETE TO authenticated
  USING (private.has_permission('finance.refunds.manage') AND EXISTS (SELECT 1 FROM public.payments p WHERE p.id = payment_allocations.payment_id AND private.can_access_branch(p.branch_id)));

CREATE POLICY "student_refunds_select" ON public.student_refunds FOR SELECT TO authenticated
  USING ((private.has_permission('finance.payments.view') OR private.has_permission('finance.refunds.manage') OR private.has_permission('finance.reports.view')) AND private.can_access_branch(branch_id));
CREATE POLICY "student_refunds_insert" ON public.student_refunds FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('finance.refunds.manage') AND private.can_access_branch(branch_id));

CREATE POLICY "vendors_select" ON public.vendors FOR SELECT TO authenticated
  USING ((private.has_permission('finance.payables.view') OR private.has_permission('finance.expenses.view')) AND private.can_access_branch(branch_id));
CREATE POLICY "vendors_manage" ON public.vendors FOR ALL TO authenticated
  USING (private.has_permission('finance.payables.manage') AND private.can_access_branch(branch_id))
  WITH CHECK (private.has_permission('finance.payables.manage') AND private.can_access_branch(branch_id));

CREATE POLICY "vendor_bills_select" ON public.vendor_bills FOR SELECT TO authenticated
  USING ((private.has_permission('finance.payables.view') OR private.has_permission('finance.gst.view') OR private.has_permission('finance.reports.view')) AND private.can_access_branch(branch_id));
CREATE POLICY "vendor_bills_manage" ON public.vendor_bills FOR ALL TO authenticated
  USING (private.has_permission('finance.payables.manage') AND private.can_access_branch(branch_id))
  WITH CHECK (private.has_permission('finance.payables.manage') AND private.can_access_branch(branch_id));

CREATE POLICY "vendor_payments_select" ON public.vendor_payments FOR SELECT TO authenticated
  USING ((private.has_permission('finance.payables.view') OR private.has_permission('finance.reports.view')) AND private.can_access_branch(branch_id));
CREATE POLICY "vendor_payments_insert" ON public.vendor_payments FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('finance.payables.manage') AND private.can_access_branch(branch_id));

DROP POLICY IF EXISTS "expenses_select" ON public.expenses;
DROP POLICY IF EXISTS "expenses_insert" ON public.expenses;
DROP POLICY IF EXISTS "expenses_update" ON public.expenses;
DROP POLICY IF EXISTS "expenses_delete" ON public.expenses;

CREATE POLICY "expenses_select" ON public.expenses FOR SELECT TO authenticated
  USING ((private.has_permission('finance.expenses.view') OR private.has_permission('finance:read') OR recorded_by = (SELECT auth.uid())) AND private.can_access_branch(branch_id));
CREATE POLICY "expenses_insert" ON public.expenses FOR INSERT TO authenticated
  WITH CHECK ((private.has_permission('finance.expenses.manage') OR private.has_permission('finance:create')) AND private.can_access_branch(branch_id));
CREATE POLICY "expenses_update" ON public.expenses FOR UPDATE TO authenticated
  USING ((private.has_permission('finance.expenses.approve') OR private.has_permission('finance:approve') OR (private.has_permission('finance.expenses.manage') AND status = 'pending')) AND private.can_access_branch(branch_id))
  WITH CHECK ((private.has_permission('finance.expenses.approve') OR private.has_permission('finance:approve') OR private.has_permission('finance.expenses.manage')) AND private.can_access_branch(branch_id));
CREATE POLICY "expenses_delete" ON public.expenses FOR DELETE TO authenticated
  USING (private.has_permission('finance:delete') AND status = 'pending' AND private.can_access_branch(branch_id));

-- 14. Transactional Accounting RPCs (SECURITY INVOKER)

-- 14a. Post Balanced Double-Entry Journal Entry (Manual or Opening Balances)
CREATE OR REPLACE FUNCTION public.post_journal_entry_tx(
  p_branch_id UUID,
  p_entry_date DATE,
  p_description TEXT,
  p_source_type TEXT DEFAULT 'manual',
  p_reference_no TEXT DEFAULT NULL,
  p_lines JSONB DEFAULT '[]'::jsonb
)
RETURNS public.journal_entries
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_je public.journal_entries;
  v_item JSONB;
  v_idx INTEGER := 0;
BEGIN
  IF NOT private.has_permission('finance.journals.post') THEN
    RAISE EXCEPTION 'Missing permission to post journal entries';
  END IF;

  IF NOT private.can_access_branch(p_branch_id) THEN
    RAISE EXCEPTION 'Branch access denied for journal posting';
  END IF;

  IF p_source_type NOT IN ('manual', 'opening_balance') THEN
    RAISE EXCEPTION 'Invalid manual source type: %', p_source_type;
  END IF;

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    p_branch_id, p_entry_date, trim(p_description), p_source_type, p_reference_no, 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_lines, '[]'::jsonb))
  LOOP
    v_idx := v_idx + 1;
    INSERT INTO public.journal_lines (
      journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id, vendor_id
    ) VALUES (
      v_je.id,
      v_idx,
      (v_item->>'account_id')::uuid,
      p_branch_id,
      COALESCE((v_item->>'debit_inr')::numeric, 0),
      COALESCE((v_item->>'credit_inr')::numeric, 0),
      NULLIF(trim(COALESCE(v_item->>'description', '')), ''),
      NULLIF(v_item->>'student_id', '')::uuid,
      NULLIF(v_item->>'vendor_id', '')::uuid
    );
  END LOOP;

  RETURN v_je;
END;
$$;

-- 14b. Atomic Mirror Reversal of Posted Journal Entry
CREATE OR REPLACE FUNCTION public.reverse_journal_entry_tx(
  p_journal_entry_id UUID,
  p_reversal_date DATE,
  p_reason TEXT
)
RETURNS public.journal_entries
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_orig public.journal_entries;
  v_rev public.journal_entries;
  v_line RECORD;
  v_idx INTEGER := 0;
BEGIN
  IF NOT private.has_permission('finance.journals.reverse') THEN
    RAISE EXCEPTION 'Missing permission to reverse journal entries';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Reversal reason (minimum 3 characters) is required';
  END IF;

  SELECT * INTO v_orig
  FROM public.journal_entries
  WHERE id = p_journal_entry_id
  FOR UPDATE;

  IF NOT FOUND OR NOT private.can_access_branch(v_orig.branch_id) THEN
    RAISE EXCEPTION 'Journal entry not found or branch access denied';
  END IF;

  IF v_orig.status <> 'posted' THEN
    RAISE EXCEPTION 'Only posted journal entries can be reversed (current status: %)', v_orig.status;
  END IF;

  IF v_orig.reversed_by_entry_id IS NOT NULL THEN
    RAISE EXCEPTION 'Journal entry % has already been reversed', v_orig.entry_number;
  END IF;

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, source_id, reference_no,
    status, reversed_entry_id, posted_by, created_by
  ) VALUES (
    v_orig.branch_id,
    p_reversal_date,
    'Reversal of ' || v_orig.entry_number || ': ' || trim(p_reason),
    'reversal',
    v_orig.id,
    v_orig.entry_number,
    'posted',
    v_orig.id,
    (SELECT auth.uid()),
    (SELECT auth.uid())
  )
  RETURNING * INTO v_rev;

  FOR v_line IN
    SELECT * FROM public.journal_lines WHERE journal_entry_id = v_orig.id ORDER BY line_no ASC
  LOOP
    v_idx := v_idx + 1;
    INSERT INTO public.journal_lines (
      journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id, vendor_id
    ) VALUES (
      v_rev.id,
      v_idx,
      v_line.account_id,
      v_line.branch_id,
      v_line.credit_inr,
      v_line.debit_inr,
      'Reversal: ' || COALESCE(v_line.description, v_orig.description),
      v_line.student_id,
      v_line.vendor_id
    );
  END LOOP;

  UPDATE public.journal_entries
  SET status = 'reversed', reversed_by_entry_id = v_rev.id
  WHERE id = v_orig.id;

  RETURN v_rev;
END;
$$;

-- 14c. Atomic Enrollment Invoice Generation (Prevents Double Revenue Recognition & Posts GL)
CREATE OR REPLACE FUNCTION public.generate_enrollment_invoice_tx(
  p_enrollment_id UUID,
  p_issue_date DATE DEFAULT NULL,
  p_due_date DATE DEFAULT NULL,
  p_tax_mode TEXT DEFAULT 'inclusive',
  p_gst_type TEXT DEFAULT 'intra_state',
  p_tax_rate_pct NUMERIC DEFAULT 18.00,
  p_sac_code TEXT DEFAULT '999293',
  p_place_of_supply TEXT DEFAULT 'Karnataka',
  p_student_gstin TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_enr RECORD;
  v_student RECORD;
  v_batch RECORD;
  v_course RECORD;
  v_issue DATE := COALESCE(p_issue_date, (timezone('Asia/Kolkata', now()))::date);
  v_due DATE := COALESCE(p_due_date, COALESCE(p_issue_date, (timezone('Asia/Kolkata', now()))::date) + 7);
  v_rate NUMERIC(5, 2) := CASE WHEN p_tax_mode = 'exempt' OR p_gst_type = 'exempt' THEN 0 ELSE COALESCE(p_tax_rate_pct, 18.00) END;
  v_subtotal NUMERIC(12, 2);
  v_total_tax NUMERIC(12, 2);
  v_cgst NUMERIC(12, 2) := 0;
  v_sgst NUMERIC(12, 2) := 0;
  v_igst NUMERIC(12, 2) := 0;
  v_inv_num TEXT;
  v_je public.journal_entries;
  v_inv public.invoices;
  v_line_no INTEGER := 2;
BEGIN
  IF NOT (private.has_permission('finance.invoices.manage') OR private.has_permission('finance:create')) THEN
    RAISE EXCEPTION 'Missing permission to generate invoices';
  END IF;

  SELECT * INTO v_enr FROM public.enrollments WHERE id = p_enrollment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enrollment not found or access denied';
  END IF;

  IF v_enr.invoice_id IS NOT NULL THEN
    RAISE EXCEPTION 'Revenue already recognized: enrollment already has an active invoice (%). Void or issue a credit note instead.', COALESCE(v_enr.invoice_reference, v_enr.invoice_id::text);
  END IF;

  IF v_enr.status IN ('cancelled', 'dropped') THEN
    RAISE EXCEPTION 'Cannot generate tuition invoice for % enrollment', v_enr.status;
  END IF;

  SELECT id, branch_id, full_name INTO v_student FROM public.students WHERE id = v_enr.student_id;
  SELECT id, branch_id, code, name INTO v_batch FROM public.batches WHERE id = v_enr.batch_id;
  SELECT id, code, title INTO v_course FROM public.courses WHERE id = v_enr.course_id;

  IF NOT private.can_access_branch(v_batch.branch_id) THEN
    RAISE EXCEPTION 'Branch access denied for enrollment invoicing';
  END IF;

  IF v_enr.net_fee_inr <= 0 THEN
    RAISE EXCEPTION 'Net payable fee must be greater than zero to generate an invoice';
  END IF;

  IF p_tax_mode = 'exempt' OR p_gst_type = 'exempt' OR v_rate = 0 THEN
    v_subtotal := v_enr.net_fee_inr;
    v_total_tax := 0;
  ELSIF p_tax_mode = 'inclusive' THEN
    v_subtotal := ROUND(v_enr.net_fee_inr / (1 + (v_rate / 100.0)), 2);
    v_total_tax := v_enr.net_fee_inr - v_subtotal;
  ELSE
    v_subtotal := v_enr.net_fee_inr;
    v_total_tax := ROUND(v_subtotal * (v_rate / 100.0), 2);
  END IF;

  IF p_gst_type = 'intra_state' AND v_total_tax > 0 THEN
    v_cgst := ROUND(v_total_tax / 2.0, 2);
    v_sgst := v_total_tax - v_cgst;
  ELSIF p_gst_type = 'inter_state' AND v_total_tax > 0 THEN
    v_igst := v_total_tax;
  END IF;

  v_inv_num := public.generate_finance_doc_number('INV', 'public.invoice_number_seq');

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    v_batch.branch_id,
    v_issue,
    'Tuition Invoice ' || v_inv_num || ' — ' || v_student.full_name || ' (' || v_course.code || ')',
    'invoice',
    v_inv_num,
    'posted',
    (SELECT auth.uid()),
    (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.invoices (
    invoice_number, branch_id, student_id, enrollment_id, invoice_type, sac_code,
    tax_mode, gst_type, tax_rate_pct, issue_date, due_date,
    subtotal_inr, tax_inr, cgst_inr, sgst_inr, igst_inr, paid_inr, credited_inr,
    status, place_of_supply_state, student_gstin, notes, journal_entry_id, created_by
  ) VALUES (
    v_inv_num, v_batch.branch_id, v_enr.student_id, v_enr.id, 'tuition', COALESCE(p_sac_code, '999293'),
    p_tax_mode, p_gst_type, v_rate, v_issue, v_due,
    v_subtotal, v_total_tax, v_cgst, v_sgst, v_igst, 0, 0,
    'pending', p_place_of_supply, p_student_gstin, p_notes, v_je.id, (SELECT auth.uid())
  )
  RETURNING * INTO v_inv;

  UPDATE public.journal_entries SET source_id = v_inv.id WHERE id = v_je.id;

  -- Double-entry lines: DR 1200 AR / CR 4100 Tuition + CR GST Output
  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
  VALUES
    (v_je.id, 1, private.coa_id('1200'), v_batch.branch_id, v_inv.total_inr, 0, 'Accounts Receivable: ' || v_inv_num, v_enr.student_id),
    (v_je.id, 2, private.coa_id('4100'), v_batch.branch_id, 0, v_subtotal, 'Course Tuition: ' || v_course.title, v_enr.student_id);

  IF v_cgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2110'), v_batch.branch_id, 0, v_cgst, 'Output CGST on ' || v_inv_num, v_enr.student_id);
  END IF;
  IF v_sgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2120'), v_batch.branch_id, 0, v_sgst, 'Output SGST on ' || v_inv_num, v_enr.student_id);
  END IF;
  IF v_igst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2130'), v_batch.branch_id, 0, v_igst, 'Output IGST on ' || v_inv_num, v_enr.student_id);
  END IF;

  INSERT INTO public.invoice_items (
    invoice_id, description, sac_code, quantity, unit_price_inr, discount_inr, taxable_inr, tax_rate_pct, tax_inr, line_total_inr
  ) VALUES (
    v_inv.id, v_course.title || ' (' || v_batch.code || ')', COALESCE(p_sac_code, '999293'), 1,
    v_enr.total_fee_inr, v_enr.discount_inr, v_subtotal, v_rate, v_total_tax, v_inv.total_inr
  );

  UPDATE public.enrollments
  SET invoice_id = v_inv.id,
      invoice_reference = v_inv.invoice_number,
      payment_status = 'invoiced'
  WHERE id = v_enr.id;

  INSERT INTO public.student_activities (student_id, actor_id, activity_type, summary, metadata)
  VALUES (
    v_enr.student_id,
    (SELECT auth.uid()),
    'note',
    'Generated tuition invoice ' || v_inv_num || ' (INR ' || v_inv.total_inr::text || ')',
    jsonb_build_object('invoice_id', v_inv.id, 'invoice_number', v_inv_num, 'total_inr', v_inv.total_inr)
  );

  RETURN v_inv;
END;
$$;

-- 14d. Create Standalone Academic Misc Invoice (Workshop / Exam / Cert Fee)
CREATE OR REPLACE FUNCTION public.create_standalone_invoice_tx(
  p_student_id UUID,
  p_description TEXT,
  p_amount_inr NUMERIC,
  p_issue_date DATE DEFAULT NULL,
  p_due_date DATE DEFAULT NULL,
  p_tax_mode TEXT DEFAULT 'inclusive',
  p_gst_type TEXT DEFAULT 'intra_state',
  p_tax_rate_pct NUMERIC DEFAULT 18.00,
  p_sac_code TEXT DEFAULT '999293',
  p_notes TEXT DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_student RECORD;
  v_issue DATE := COALESCE(p_issue_date, (timezone('Asia/Kolkata', now()))::date);
  v_due DATE := COALESCE(p_due_date, COALESCE(p_issue_date, (timezone('Asia/Kolkata', now()))::date) + 7);
  v_rate NUMERIC(5, 2) := CASE WHEN p_tax_mode = 'exempt' OR p_gst_type = 'exempt' THEN 0 ELSE COALESCE(p_tax_rate_pct, 18.00) END;
  v_subtotal NUMERIC(12, 2);
  v_total_tax NUMERIC(12, 2);
  v_cgst NUMERIC(12, 2) := 0;
  v_sgst NUMERIC(12, 2) := 0;
  v_igst NUMERIC(12, 2) := 0;
  v_inv_num TEXT;
  v_je public.journal_entries;
  v_inv public.invoices;
  v_line_no INTEGER := 2;
BEGIN
  IF NOT (private.has_permission('finance.invoices.manage') OR private.has_permission('finance:create')) THEN
    RAISE EXCEPTION 'Missing permission to create invoices';
  END IF;

  SELECT id, branch_id, full_name INTO v_student FROM public.students WHERE id = p_student_id;
  IF NOT FOUND OR NOT private.can_access_branch(v_student.branch_id) THEN
    RAISE EXCEPTION 'Student not found or branch access denied';
  END IF;

  IF p_amount_inr <= 0 THEN
    RAISE EXCEPTION 'Invoice amount must be greater than zero';
  END IF;

  IF p_tax_mode = 'exempt' OR p_gst_type = 'exempt' OR v_rate = 0 THEN
    v_subtotal := ROUND(p_amount_inr, 2);
    v_total_tax := 0;
  ELSIF p_tax_mode = 'inclusive' THEN
    v_subtotal := ROUND(p_amount_inr / (1 + (v_rate / 100.0)), 2);
    v_total_tax := ROUND(p_amount_inr, 2) - v_subtotal;
  ELSE
    v_subtotal := ROUND(p_amount_inr, 2);
    v_total_tax := ROUND(v_subtotal * (v_rate / 100.0), 2);
  END IF;

  IF p_gst_type = 'intra_state' AND v_total_tax > 0 THEN
    v_cgst := ROUND(v_total_tax / 2.0, 2);
    v_sgst := v_total_tax - v_cgst;
  ELSIF p_gst_type = 'inter_state' AND v_total_tax > 0 THEN
    v_igst := v_total_tax;
  END IF;

  v_inv_num := public.generate_finance_doc_number('INV', 'public.invoice_number_seq');

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    v_student.branch_id, v_issue, 'Fee Invoice ' || v_inv_num || ' — ' || v_student.full_name,
    'invoice', v_inv_num, 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.invoices (
    invoice_number, branch_id, student_id, invoice_type, sac_code,
    tax_mode, gst_type, tax_rate_pct, issue_date, due_date,
    subtotal_inr, tax_inr, cgst_inr, sgst_inr, igst_inr,
    status, notes, journal_entry_id, created_by
  ) VALUES (
    v_inv_num, v_student.branch_id, p_student_id, 'misc', COALESCE(p_sac_code, '999293'),
    p_tax_mode, p_gst_type, v_rate, v_issue, v_due,
    v_subtotal, v_total_tax, v_cgst, v_sgst, v_igst,
    'pending', p_notes, v_je.id, (SELECT auth.uid())
  )
  RETURNING * INTO v_inv;

  UPDATE public.journal_entries SET source_id = v_inv.id WHERE id = v_je.id;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
  VALUES
    (v_je.id, 1, private.coa_id('1200'), v_student.branch_id, v_inv.total_inr, 0, 'Accounts Receivable: ' || v_inv_num, p_student_id),
    (v_je.id, 2, private.coa_id('4110'), v_student.branch_id, 0, v_subtotal, trim(p_description), p_student_id);

  IF v_cgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2110'), v_student.branch_id, 0, v_cgst, 'Output CGST on ' || v_inv_num, p_student_id);
  END IF;
  IF v_sgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2120'), v_student.branch_id, 0, v_sgst, 'Output SGST on ' || v_inv_num, p_student_id);
  END IF;
  IF v_igst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2130'), v_student.branch_id, 0, v_igst, 'Output IGST on ' || v_inv_num, p_student_id);
  END IF;

  INSERT INTO public.invoice_items (
    invoice_id, description, sac_code, quantity, unit_price_inr, discount_inr, taxable_inr, tax_rate_pct, tax_inr, line_total_inr
  ) VALUES (
    v_inv.id, trim(p_description), COALESCE(p_sac_code, '999293'), 1, p_amount_inr, 0, v_subtotal, v_rate, v_total_tax, v_inv.total_inr
  );

  RETURN v_inv;
END;
$$;

-- 14e. Atomic Payment Collection & Multi/Partial Allocation (Syncs Invoices, Enrollments, Bank, GL)
CREATE OR REPLACE FUNCTION public.record_payment_tx(
  p_student_id UUID,
  p_bank_account_id UUID,
  p_amount_inr NUMERIC,
  p_method TEXT,
  p_payment_date DATE DEFAULT NULL,
  p_reference_no TEXT DEFAULT NULL,
  p_allocations JSONB DEFAULT '[]'::jsonb,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_student RECORD;
  v_bank RECORD;
  v_rcpt_num TEXT;
  v_pay_date DATE := COALESCE(p_payment_date, (timezone('Asia/Kolkata', now()))::date);
  v_je public.journal_entries;
  v_pay public.payments;
  v_item JSONB;
  v_inv RECORD;
  v_alloc_amt NUMERIC(12, 2);
  v_total_allocated NUMERIC(12, 2) := 0;
  v_unallocated NUMERIC(12, 2) := 0;
  v_primary_invoice_id UUID := NULL;
  v_new_paid NUMERIC(12, 2);
  v_new_status TEXT;
  v_line_no INTEGER := 1;
BEGIN
  IF NOT (private.has_permission('finance.payments.collect') OR private.has_permission('finance:create')) THEN
    RAISE EXCEPTION 'Missing permission to collect student payments';
  END IF;

  IF p_amount_inr <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT * INTO v_pay FROM public.payments WHERE idempotency_key = trim(p_idempotency_key);
    IF FOUND THEN
      RETURN v_pay;
    END IF;
  END IF;

  SELECT id, branch_id, full_name INTO v_student FROM public.students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_student.branch_id) THEN
    RAISE EXCEPTION 'Student not found or branch access denied';
  END IF;

  SELECT id, branch_id, gl_account_id, name, is_active INTO v_bank
  FROM public.bank_cash_accounts
  WHERE id = p_bank_account_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_bank.is_active OR NOT private.can_access_branch(v_bank.branch_id) THEN
    RAISE EXCEPTION 'Deposit account inactive, not found, or branch access denied';
  END IF;

  IF v_bank.branch_id IS DISTINCT FROM v_student.branch_id AND NOT private.has_all_branch_access() THEN
    RAISE EXCEPTION 'Deposit account must belong to the student branch';
  END IF;

  v_rcpt_num := public.generate_finance_doc_number('RCPT', 'public.receipt_number_seq');

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    v_student.branch_id,
    v_pay_date,
    'Receipt ' || v_rcpt_num || ' from ' || v_student.full_name || ' (' || upper(p_method) || ')',
    'payment',
    v_rcpt_num,
    'posted',
    (SELECT auth.uid()),
    (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.payments (
    receipt_number, branch_id, student_id, bank_account_id, amount_inr, payment_date,
    method, reference_no, status, notes, idempotency_key, journal_entry_id, recorded_by
  ) VALUES (
    v_rcpt_num, v_student.branch_id, p_student_id, p_bank_account_id, ROUND(p_amount_inr, 2),
    (v_pay_date::text || ' 12:00:00+05:30')::timestamptz,
    p_method, p_reference_no, 'completed', p_notes, NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), v_je.id, (SELECT auth.uid())
  )
  RETURNING * INTO v_pay;

  -- Process allocations in deterministic invoice UUID order
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) AS value
    ORDER BY (value->>'invoice_id')::uuid ASC
  LOOP
    v_alloc_amt := ROUND((v_item->>'allocated_inr')::numeric, 2);
    IF v_alloc_amt <= 0 THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_inv
    FROM public.invoices
    WHERE id = (v_item->>'invoice_id')::uuid
    FOR UPDATE;

    IF NOT FOUND OR v_inv.student_id <> p_student_id THEN
      RAISE EXCEPTION 'Allocated invoice not found for student';
    END IF;

    IF v_inv.status IN ('draft', 'void') THEN
      RAISE EXCEPTION 'Cannot allocate payment to % invoice %', v_inv.status, v_inv.invoice_number;
    END IF;

    IF v_alloc_amt > v_inv.balance_inr THEN
      RAISE EXCEPTION 'Allocation (INR %) exceeds invoice % balance (INR %)', v_alloc_amt, v_inv.invoice_number, v_inv.balance_inr;
    END IF;

    v_total_allocated := v_total_allocated + v_alloc_amt;
    IF v_total_allocated > ROUND(p_amount_inr, 2) THEN
      RAISE EXCEPTION 'Total allocated amount exceeds receipt amount';
    END IF;

    IF v_primary_invoice_id IS NULL THEN
      v_primary_invoice_id := v_inv.id;
    END IF;

    INSERT INTO public.payment_allocations (payment_id, invoice_id, allocated_inr, created_by)
    VALUES (v_pay.id, v_inv.id, v_alloc_amt, (SELECT auth.uid()));

    v_new_paid := v_inv.paid_inr + v_alloc_amt;
    v_new_status := CASE
      WHEN (v_inv.total_inr - v_new_paid - v_inv.credited_inr) <= 0 THEN 'paid'
      WHEN v_new_paid > 0 OR v_inv.credited_inr > 0 THEN 'partially_paid'
      ELSE 'pending'
    END;

    UPDATE public.invoices
    SET paid_inr = v_new_paid, status = v_new_status
    WHERE id = v_inv.id;

    -- Sync linked enrollment payment_status automatically
    IF v_inv.enrollment_id IS NOT NULL THEN
      UPDATE public.enrollments
      SET payment_status = CASE WHEN v_new_status = 'paid' THEN 'paid' ELSE 'partially_paid' END
      WHERE id = v_inv.enrollment_id;
    END IF;
  END LOOP;

  v_unallocated := ROUND(p_amount_inr, 2) - v_total_allocated;

  UPDATE public.payments
  SET invoice_id = v_primary_invoice_id,
      allocated_inr = v_total_allocated
  WHERE id = v_pay.id
  RETURNING * INTO v_pay;

  UPDATE public.journal_entries SET source_id = v_pay.id WHERE id = v_je.id;

  -- Debit Deposit Bank/Cash Account
  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
  VALUES (v_je.id, 1, v_bank.gl_account_id, v_student.branch_id, ROUND(p_amount_inr, 2), 0, 'Deposit to ' || v_bank.name || ' (' || v_rcpt_num || ')', p_student_id);

  IF v_total_allocated > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('1200'), v_student.branch_id, 0, v_total_allocated, 'Settlement of Student AR (' || v_rcpt_num || ')', p_student_id);
  END IF;

  IF v_unallocated > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2020'), v_student.branch_id, 0, v_unallocated, 'Student Fee Advance (' || v_rcpt_num || ')', p_student_id);
  END IF;

  UPDATE public.bank_cash_accounts
  SET current_balance_inr = current_balance_inr + ROUND(p_amount_inr, 2)
  WHERE id = p_bank_account_id;

  INSERT INTO public.bank_transactions (
    branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no,
    source_type, source_id, journal_entry_id, created_by
  ) VALUES (
    v_student.branch_id, p_bank_account_id, v_pay_date, 'receipt', 'inflow', ROUND(p_amount_inr, 2),
    'Student fee receipt ' || v_rcpt_num || ' — ' || v_student.full_name,
    COALESCE(p_reference_no, v_rcpt_num), 'payment', v_pay.id, v_je.id, (SELECT auth.uid())
  );

  INSERT INTO public.student_activities (student_id, actor_id, activity_type, summary, metadata)
  VALUES (
    p_student_id,
    (SELECT auth.uid()),
    'note',
    'Received payment ' || v_rcpt_num || ' (INR ' || ROUND(p_amount_inr, 2)::text || ')',
    jsonb_build_object('payment_id', v_pay.id, 'receipt_number', v_rcpt_num, 'allocated_inr', v_total_allocated)
  );

  RETURN v_pay;
END;
$$;

-- 14f. Issue Credit Note against Invoice (Reduces Balance & Posts Reversal Contra-Revenue + GST)
CREATE OR REPLACE FUNCTION public.issue_credit_note_tx(
  p_invoice_id UUID,
  p_amount_inr NUMERIC,
  p_reason TEXT,
  p_issue_date DATE DEFAULT NULL
)
RETURNS public.credit_notes
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_inv RECORD;
  v_issue DATE := COALESCE(p_issue_date, (timezone('Asia/Kolkata', now()))::date);
  v_cn_num TEXT;
  v_subtotal NUMERIC(12, 2);
  v_tax NUMERIC(12, 2);
  v_cgst NUMERIC(12, 2) := 0;
  v_sgst NUMERIC(12, 2) := 0;
  v_igst NUMERIC(12, 2) := 0;
  v_je public.journal_entries;
  v_cn public.credit_notes;
  v_line_no INTEGER := 1;
  v_new_credited NUMERIC(12, 2);
  v_new_status TEXT;
BEGIN
  IF NOT private.has_permission('finance.invoices.manage') THEN
    RAISE EXCEPTION 'Missing permission to issue credit notes';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Credit note reason (minimum 3 characters) is required';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_inv.branch_id) THEN
    RAISE EXCEPTION 'Invoice not found or branch access denied';
  END IF;

  IF v_inv.status IN ('draft', 'void') THEN
    RAISE EXCEPTION 'Cannot issue credit note on % invoice', v_inv.status;
  END IF;

  IF ROUND(p_amount_inr, 2) <= 0 OR ROUND(p_amount_inr, 2) > v_inv.balance_inr THEN
    RAISE EXCEPTION 'Credit note amount (INR %) must be within remaining invoice balance (INR %)', p_amount_inr, v_inv.balance_inr;
  END IF;

  IF v_inv.tax_rate_pct > 0 AND v_inv.gst_type <> 'exempt' THEN
    v_subtotal := ROUND(p_amount_inr / (1 + (v_inv.tax_rate_pct / 100.0)), 2);
    v_tax := ROUND(p_amount_inr, 2) - v_subtotal;
  ELSE
    v_subtotal := ROUND(p_amount_inr, 2);
    v_tax := 0;
  END IF;

  IF v_inv.gst_type = 'intra_state' AND v_tax > 0 THEN
    v_cgst := ROUND(v_tax / 2.0, 2);
    v_sgst := v_tax - v_cgst;
  ELSIF v_inv.gst_type = 'inter_state' AND v_tax > 0 THEN
    v_igst := v_tax;
  END IF;

  v_cn_num := public.generate_finance_doc_number('CN', 'public.credit_note_seq');

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    v_inv.branch_id, v_issue, 'Credit Note ' || v_cn_num || ' against ' || v_inv.invoice_number,
    'credit_note', v_cn_num, 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.credit_notes (
    credit_note_number, invoice_id, student_id, branch_id, issue_date,
    subtotal_inr, cgst_inr, sgst_inr, igst_inr, tax_inr, reason, journal_entry_id, created_by
  ) VALUES (
    v_cn_num, v_inv.id, v_inv.student_id, v_inv.branch_id, v_issue,
    v_subtotal, v_cgst, v_sgst, v_igst, v_tax, trim(p_reason), v_je.id, (SELECT auth.uid())
  )
  RETURNING * INTO v_cn;

  UPDATE public.journal_entries SET source_id = v_cn.id WHERE id = v_je.id;

  -- DR 4200 Contra-Revenue + DR Output GST / CR 1200 AR
  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
  VALUES (v_je.id, 1, private.coa_id('4200'), v_inv.branch_id, v_subtotal, 0, 'Credit Note ' || v_cn_num || ': ' || trim(p_reason), v_inv.student_id);

  IF v_cgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2110'), v_inv.branch_id, v_cgst, 0, 'Reverse CGST Output (' || v_cn_num || ')', v_inv.student_id);
  END IF;
  IF v_sgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2120'), v_inv.branch_id, v_sgst, 0, 'Reverse SGST Output (' || v_cn_num || ')', v_inv.student_id);
  END IF;
  IF v_igst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2130'), v_inv.branch_id, v_igst, 0, 'Reverse IGST Output (' || v_cn_num || ')', v_inv.student_id);
  END IF;

  v_line_no := v_line_no + 1;
  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
  VALUES (v_je.id, v_line_no, private.coa_id('1200'), v_inv.branch_id, 0, v_cn.total_inr, 'AR Reduction (' || v_cn_num || ')', v_inv.student_id);

  v_new_credited := v_inv.credited_inr + v_cn.total_inr;
  v_new_status := CASE
    WHEN (v_inv.total_inr - v_inv.paid_inr - v_new_credited) <= 0 THEN CASE WHEN v_inv.paid_inr > 0 THEN 'paid' ELSE 'void' END
    WHEN v_inv.paid_inr > 0 OR v_new_credited > 0 THEN 'partially_paid'
    ELSE v_inv.status
  END;

  UPDATE public.invoices
  SET credited_inr = v_new_credited, status = v_new_status
  WHERE id = v_inv.id;

  IF v_inv.enrollment_id IS NOT NULL AND v_new_status = 'paid' THEN
    UPDATE public.enrollments SET payment_status = 'paid' WHERE id = v_inv.enrollment_id;
  ELSIF v_inv.enrollment_id IS NOT NULL AND v_new_status = 'void' AND v_inv.paid_inr = 0 THEN
    UPDATE public.enrollments SET payment_status = 'waived' WHERE id = v_inv.enrollment_id;
  END IF;

  RETURN v_cn;
END;
$$;

-- 14g. Void Unpaid Invoice (Reverses GL Entry & Unlocks Enrollment)
CREATE OR REPLACE FUNCTION public.void_invoice_tx(
  p_invoice_id UUID,
  p_reason TEXT
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_inv public.invoices;
  v_rev public.journal_entries;
BEGIN
  IF NOT private.has_permission('finance.invoices.manage') THEN
    RAISE EXCEPTION 'Missing permission to void invoices';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Void reason (minimum 3 characters) is required';
  END IF;

  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_inv.branch_id) THEN
    RAISE EXCEPTION 'Invoice not found or branch access denied';
  END IF;

  IF v_inv.status = 'void' THEN
    RETURN v_inv;
  END IF;

  IF v_inv.paid_inr > 0 OR v_inv.credited_inr > 0 THEN
    RAISE EXCEPTION 'Cannot void invoice with recorded payments or credit notes; issue a refund first';
  END IF;

  IF v_inv.journal_entry_id IS NOT NULL THEN
    -- Reverse using internal mirror logic (requires posted status on JE)
    PERFORM public.reverse_journal_entry_tx(
      v_inv.journal_entry_id,
      (timezone('Asia/Kolkata', now()))::date,
      'Void invoice ' || v_inv.invoice_number || ': ' || trim(p_reason)
    );
  END IF;

  UPDATE public.invoices
  SET status = 'void', void_reason = trim(p_reason), voided_at = timezone('utc', now())
  WHERE id = v_inv.id
  RETURNING * INTO v_inv;

  IF v_inv.enrollment_id IS NOT NULL THEN
    UPDATE public.enrollments
    SET invoice_id = NULL, invoice_reference = NULL, payment_status = 'pending'
    WHERE id = v_inv.enrollment_id AND invoice_id = v_inv.id;
  END IF;

  RETURN v_inv;
END;
$$;

-- 14h. Atomic Student Refund (Adjusts Payment, Invoice Balance, Enrollment Status, Bank & GL)
CREATE OR REPLACE FUNCTION public.refund_student_payment_tx(
  p_payment_id UUID,
  p_bank_account_id UUID,
  p_amount_inr NUMERIC,
  p_method TEXT,
  p_reason TEXT,
  p_refund_date DATE DEFAULT NULL,
  p_reference_no TEXT DEFAULT NULL
)
RETURNS public.student_refunds
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_pay RECORD;
  v_bank RECORD;
  v_rfd_date DATE := COALESCE(p_refund_date, (timezone('Asia/Kolkata', now()))::date);
  v_rfd_num TEXT;
  v_je public.journal_entries;
  v_rfd public.student_refunds;
  v_alloc RECORD;
  v_inv RECORD;
  v_remaining_to_unallocate NUMERIC(12, 2);
  v_reduce_alloc NUMERIC(12, 2);
  v_from_advance NUMERIC(12, 2);
  v_from_ar NUMERIC(12, 2);
  v_line_no INTEGER := 1;
BEGIN
  IF NOT private.has_permission('finance.refunds.manage') THEN
    RAISE EXCEPTION 'Missing permission to issue student refunds';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Refund reason (minimum 3 characters) is required';
  END IF;

  SELECT * INTO v_pay FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_pay.branch_id) THEN
    RAISE EXCEPTION 'Payment not found or branch access denied';
  END IF;

  IF ROUND(p_amount_inr, 2) <= 0 OR ROUND(p_amount_inr, 2) > (v_pay.amount_inr - v_pay.refunded_inr) THEN
    RAISE EXCEPTION 'Refund exceeds remaining refundable balance (INR %)', (v_pay.amount_inr - v_pay.refunded_inr);
  END IF;

  SELECT id, branch_id, gl_account_id, name INTO v_bank
  FROM public.bank_cash_accounts WHERE id = p_bank_account_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_bank.branch_id) THEN
    RAISE EXCEPTION 'Refund bank/cash account not found or branch access denied';
  END IF;

  v_rfd_num := public.generate_finance_doc_number('RFD', 'public.refund_number_seq');

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    v_pay.branch_id, v_rfd_date, 'Refund ' || v_rfd_num || ' against ' || v_pay.receipt_number,
    'refund', v_rfd_num, 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  v_from_advance := LEAST(v_pay.unallocated_inr, ROUND(p_amount_inr, 2));
  v_from_ar := ROUND(p_amount_inr, 2) - v_from_advance;

  -- Reduce allocations proportionally/in order if refund pulls back settled AR
  v_remaining_to_unallocate := v_from_ar;
  IF v_remaining_to_unallocate > 0 THEN
    FOR v_alloc IN
      SELECT * FROM public.payment_allocations
      WHERE payment_id = v_pay.id
      ORDER BY created_at DESC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining_to_unallocate <= 0;
      v_reduce_alloc := LEAST(v_alloc.allocated_inr, v_remaining_to_unallocate);
      v_remaining_to_unallocate := v_remaining_to_unallocate - v_reduce_alloc;

      SELECT * INTO v_inv FROM public.invoices WHERE id = v_alloc.invoice_id FOR UPDATE;
      UPDATE public.invoices
      SET paid_inr = GREATEST(paid_inr - v_reduce_alloc, 0),
          status = CASE
            WHEN GREATEST(paid_inr - v_reduce_alloc, 0) > 0 OR credited_inr > 0 THEN 'partially_paid'
            ELSE 'pending'
          END
      WHERE id = v_inv.id;

      IF v_reduce_alloc >= v_alloc.allocated_inr THEN
        DELETE FROM public.payment_allocations WHERE id = v_alloc.id;
      ELSE
        UPDATE public.payment_allocations
        SET allocated_inr = allocated_inr - v_reduce_alloc
        WHERE id = v_alloc.id;
      END IF;

      IF v_inv.enrollment_id IS NOT NULL THEN
        UPDATE public.enrollments
        SET payment_status = CASE
          WHEN GREATEST(v_inv.paid_inr - v_reduce_alloc, 0) > 0 THEN 'partially_paid'
          ELSE 'invoiced'
        END
        WHERE id = v_inv.enrollment_id;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.student_refunds (
    refund_number, payment_id, invoice_id, student_id, branch_id, bank_account_id,
    refund_date, amount_inr, method, reference_no, reason, journal_entry_id, created_by
  ) VALUES (
    v_rfd_num, v_pay.id, v_pay.invoice_id, v_pay.student_id, v_pay.branch_id, p_bank_account_id,
    v_rfd_date, ROUND(p_amount_inr, 2), p_method, p_reference_no, trim(p_reason), v_je.id, (SELECT auth.uid())
  )
  RETURNING * INTO v_rfd;

  UPDATE public.journal_entries SET source_id = v_rfd.id WHERE id = v_je.id;

  UPDATE public.payments
  SET refunded_inr = refunded_inr + ROUND(p_amount_inr, 2),
      allocated_inr = GREATEST(allocated_inr - v_from_ar, 0),
      status = CASE WHEN (refunded_inr + ROUND(p_amount_inr, 2)) >= amount_inr THEN 'reversed' ELSE status END
  WHERE id = v_pay.id;

  IF v_from_advance > 0 THEN
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('2020'), v_pay.branch_id, v_from_advance, 0, 'Refund Student Advance (' || v_rfd_num || ')', v_pay.student_id);
    v_line_no := v_line_no + 1;
  END IF;
  IF v_from_ar > 0 THEN
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
    VALUES (v_je.id, v_line_no, private.coa_id('1200'), v_pay.branch_id, v_from_ar, 0, 'Refund Restores AR Balance (' || v_rfd_num || ')', v_pay.student_id);
    v_line_no := v_line_no + 1;
  END IF;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, student_id)
  VALUES (v_je.id, v_line_no, v_bank.gl_account_id, v_pay.branch_id, 0, ROUND(p_amount_inr, 2), 'Refund Paid Out from ' || v_bank.name, v_pay.student_id);

  UPDATE public.bank_cash_accounts
  SET current_balance_inr = current_balance_inr - ROUND(p_amount_inr, 2)
  WHERE id = p_bank_account_id;

  INSERT INTO public.bank_transactions (
    branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no,
    source_type, source_id, journal_entry_id, created_by
  ) VALUES (
    v_pay.branch_id, p_bank_account_id, v_rfd_date, 'refund', 'outflow', ROUND(p_amount_inr, 2),
    'Student refund ' || v_rfd_num || ' (' || trim(p_reason) || ')',
    COALESCE(p_reference_no, v_rfd_num), 'refund', v_rfd.id, v_je.id, (SELECT auth.uid())
  );

  RETURN v_rfd;
END;
$$;

-- 14i. Approve & Post Operating Expense to GL + Bank/Cash (Including Input GST ITC)
CREATE OR REPLACE FUNCTION public.approve_and_pay_expense_tx(
  p_expense_id UUID,
  p_bank_account_id UUID,
  p_expense_account_id UUID
)
RETURNS public.expenses
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_exp RECORD;
  v_bank RECORD;
  v_je public.journal_entries;
  v_net_expense NUMERIC(12, 2);
  v_line_no INTEGER := 1;
  v_updated public.expenses;
BEGIN
  IF NOT (private.has_permission('finance.expenses.approve') OR private.has_permission('finance:approve')) THEN
    RAISE EXCEPTION 'Missing permission to approve & pay expenses';
  END IF;

  SELECT * INTO v_exp FROM public.expenses WHERE id = p_expense_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_exp.branch_id) THEN
    RAISE EXCEPTION 'Expense not found or branch access denied';
  END IF;

  IF v_exp.status = 'paid' OR v_exp.journal_entry_id IS NOT NULL THEN
    RAISE EXCEPTION 'Expense % has already been posted to ledger', v_exp.expense_number;
  END IF;

  SELECT id, branch_id, gl_account_id, name INTO v_bank
  FROM public.bank_cash_accounts WHERE id = p_bank_account_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_bank.branch_id) THEN
    RAISE EXCEPTION 'Payment bank/cash account not found or branch access denied';
  END IF;

  v_net_expense := v_exp.amount_inr - COALESCE(v_exp.tax_inr, 0);
  IF v_net_expense <= 0 THEN
    RAISE EXCEPTION 'Expense subtotal must be positive';
  END IF;

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, source_id, reference_no, status, posted_by, created_by
  ) VALUES (
    v_exp.branch_id,
    v_exp.expense_date,
    'Expense ' || COALESCE(v_exp.expense_number, '') || ' — ' || v_exp.vendor_name || ': ' || v_exp.description,
    'expense',
    v_exp.id,
    v_exp.expense_number,
    'posted',
    (SELECT auth.uid()),
    (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
  VALUES (v_je.id, 1, p_expense_account_id, v_exp.branch_id, v_net_expense, 0, v_exp.description, v_exp.vendor_id);

  IF COALESCE(v_exp.cgst_inr, 0) > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
    VALUES (v_je.id, v_line_no, private.coa_id('1310'), v_exp.branch_id, v_exp.cgst_inr, 0, 'CGST Input Credit', v_exp.vendor_id);
  END IF;
  IF COALESCE(v_exp.sgst_inr, 0) > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
    VALUES (v_je.id, v_line_no, private.coa_id('1320'), v_exp.branch_id, v_exp.sgst_inr, 0, 'SGST Input Credit', v_exp.vendor_id);
  END IF;
  IF COALESCE(v_exp.igst_inr, 0) > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
    VALUES (v_je.id, v_line_no, private.coa_id('1330'), v_exp.branch_id, v_exp.igst_inr, 0, 'IGST Input Credit', v_exp.vendor_id);
  END IF;

  v_line_no := v_line_no + 1;
  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
  VALUES (v_je.id, v_line_no, v_bank.gl_account_id, v_exp.branch_id, 0, v_exp.amount_inr, 'Paid from ' || v_bank.name, v_exp.vendor_id);

  UPDATE public.bank_cash_accounts
  SET current_balance_inr = current_balance_inr - v_exp.amount_inr
  WHERE id = p_bank_account_id;

  INSERT INTO public.bank_transactions (
    branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no,
    source_type, source_id, journal_entry_id, created_by
  ) VALUES (
    v_exp.branch_id, p_bank_account_id, v_exp.expense_date, 'expense', 'outflow', v_exp.amount_inr,
    'Expense: ' || v_exp.vendor_name || ' — ' || v_exp.description,
    v_exp.expense_number, 'expense', v_exp.id, v_je.id, (SELECT auth.uid())
  );

  UPDATE public.expenses
  SET status = 'paid',
      approved_by = (SELECT auth.uid()),
      expense_account_id = p_expense_account_id,
      bank_account_id = p_bank_account_id,
      journal_entry_id = v_je.id
  WHERE id = v_exp.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 14j. Record Vendor Bill (Accounts Payable Accrual + Input GST ITC -> CR 2010 AP)
CREATE OR REPLACE FUNCTION public.record_vendor_bill_tx(
  p_branch_id UUID,
  p_vendor_id UUID,
  p_expense_account_id UUID,
  p_bill_date DATE,
  p_due_date DATE,
  p_subtotal_inr NUMERIC,
  p_gst_type TEXT DEFAULT 'exempt',
  p_tax_rate_pct NUMERIC DEFAULT 0,
  p_vendor_invoice_ref TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.vendor_bills
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_vendor RECORD;
  v_bill_num TEXT;
  v_rate NUMERIC(5, 2) := CASE WHEN p_gst_type = 'exempt' THEN 0 ELSE COALESCE(p_tax_rate_pct, 0) END;
  v_tax NUMERIC(12, 2);
  v_cgst NUMERIC(12, 2) := 0;
  v_sgst NUMERIC(12, 2) := 0;
  v_igst NUMERIC(12, 2) := 0;
  v_je public.journal_entries;
  v_bill public.vendor_bills;
  v_line_no INTEGER := 1;
BEGIN
  IF NOT private.has_permission('finance.payables.manage') THEN
    RAISE EXCEPTION 'Missing permission to create vendor bills';
  END IF;

  IF NOT private.can_access_branch(p_branch_id) THEN
    RAISE EXCEPTION 'Branch access denied for vendor bill';
  END IF;

  SELECT id, branch_id, name INTO v_vendor FROM public.vendors WHERE id = p_vendor_id;
  IF NOT FOUND OR v_vendor.branch_id IS DISTINCT FROM p_branch_id THEN
    RAISE EXCEPTION 'Vendor not found in selected branch';
  END IF;

  v_tax := ROUND(p_subtotal_inr * (v_rate / 100.0), 2);
  IF p_gst_type = 'intra_state' AND v_tax > 0 THEN
    v_cgst := ROUND(v_tax / 2.0, 2);
    v_sgst := v_tax - v_cgst;
  ELSIF p_gst_type = 'inter_state' AND v_tax > 0 THEN
    v_igst := v_tax;
  END IF;

  v_bill_num := public.generate_finance_doc_number('BILL', 'public.vendor_bill_seq');

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    p_branch_id, p_bill_date, 'Vendor Bill ' || v_bill_num || ' — ' || v_vendor.name,
    'vendor_bill', COALESCE(p_vendor_invoice_ref, v_bill_num), 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.vendor_bills (
    bill_number, vendor_invoice_ref, branch_id, vendor_id, expense_account_id,
    bill_date, due_date, gst_type, tax_rate_pct, subtotal_inr, cgst_inr, sgst_inr, igst_inr, tax_inr,
    status, notes, journal_entry_id, created_by
  ) VALUES (
    v_bill_num, p_vendor_invoice_ref, p_branch_id, p_vendor_id, p_expense_account_id,
    p_bill_date, p_due_date, p_gst_type, v_rate, ROUND(p_subtotal_inr, 2), v_cgst, v_sgst, v_igst, v_tax,
    'pending', p_notes, v_je.id, (SELECT auth.uid())
  )
  RETURNING * INTO v_bill;

  UPDATE public.journal_entries SET source_id = v_bill.id WHERE id = v_je.id;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
  VALUES (v_je.id, 1, p_expense_account_id, p_branch_id, v_bill.subtotal_inr, 0, 'Bill ' || v_bill_num || ': ' || v_vendor.name, p_vendor_id);

  IF v_cgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
    VALUES (v_je.id, v_line_no, private.coa_id('1310'), p_branch_id, v_cgst, 0, 'CGST Input Credit (' || v_bill_num || ')', p_vendor_id);
  END IF;
  IF v_sgst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
    VALUES (v_je.id, v_line_no, private.coa_id('1320'), p_branch_id, v_sgst, 0, 'SGST Input Credit (' || v_bill_num || ')', p_vendor_id);
  END IF;
  IF v_igst > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
    VALUES (v_je.id, v_line_no, private.coa_id('1330'), p_branch_id, v_igst, 0, 'IGST Input Credit (' || v_bill_num || ')', p_vendor_id);
  END IF;

  v_line_no := v_line_no + 1;
  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
  VALUES (v_je.id, v_line_no, private.coa_id('2010'), p_branch_id, 0, v_bill.total_inr, 'Accounts Payable: ' || v_vendor.name, p_vendor_id);

  RETURN v_bill;
END;
$$;

-- 14k. Pay Vendor Bill (Reduces AP Liability & Deducts Bank Balance)
CREATE OR REPLACE FUNCTION public.pay_vendor_bill_tx(
  p_vendor_bill_id UUID,
  p_bank_account_id UUID,
  p_amount_inr NUMERIC,
  p_method TEXT,
  p_payment_date DATE DEFAULT NULL,
  p_reference_no TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.vendor_payments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_bill RECORD;
  v_bank RECORD;
  v_pay_date DATE := COALESCE(p_payment_date, (timezone('Asia/Kolkata', now()))::date);
  v_vpay_num TEXT;
  v_je public.journal_entries;
  v_vpay public.vendor_payments;
  v_new_paid NUMERIC(12, 2);
BEGIN
  IF NOT private.has_permission('finance.payables.manage') THEN
    RAISE EXCEPTION 'Missing permission to pay vendor bills';
  END IF;

  SELECT * INTO v_bill FROM public.vendor_bills WHERE id = p_vendor_bill_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_bill.branch_id) THEN
    RAISE EXCEPTION 'Vendor bill not found or branch access denied';
  END IF;

  IF ROUND(p_amount_inr, 2) <= 0 OR ROUND(p_amount_inr, 2) > v_bill.balance_inr THEN
    RAISE EXCEPTION 'Payment (INR %) exceeds remaining bill balance (INR %)', p_amount_inr, v_bill.balance_inr;
  END IF;

  SELECT id, branch_id, gl_account_id, name INTO v_bank
  FROM public.bank_cash_accounts WHERE id = p_bank_account_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_bank.branch_id) THEN
    RAISE EXCEPTION 'Bank account not found or branch access denied';
  END IF;

  v_vpay_num := public.generate_finance_doc_number('VPAY', 'public.vendor_payment_seq');

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    v_bill.branch_id, v_pay_date, 'Vendor Payment ' || v_vpay_num || ' for ' || v_bill.bill_number,
    'vendor_payment', COALESCE(p_reference_no, v_vpay_num), 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.vendor_payments (
    payment_number, branch_id, vendor_id, vendor_bill_id, bank_account_id, payment_date,
    amount_inr, method, reference_no, notes, journal_entry_id, created_by
  ) VALUES (
    v_vpay_num, v_bill.branch_id, v_bill.vendor_id, v_bill.id, p_bank_account_id, v_pay_date,
    ROUND(p_amount_inr, 2), p_method, p_reference_no, p_notes, v_je.id, (SELECT auth.uid())
  )
  RETURNING * INTO v_vpay;

  UPDATE public.journal_entries SET source_id = v_vpay.id WHERE id = v_je.id;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description, vendor_id)
  VALUES
    (v_je.id, 1, private.coa_id('2010'), v_bill.branch_id, ROUND(p_amount_inr, 2), 0, 'Settle AP: ' || v_bill.bill_number, v_bill.vendor_id),
    (v_je.id, 2, v_bank.gl_account_id, v_bill.branch_id, 0, ROUND(p_amount_inr, 2), 'Paid from ' || v_bank.name, v_bill.vendor_id);

  v_new_paid := v_bill.paid_inr + ROUND(p_amount_inr, 2);
  UPDATE public.vendor_bills
  SET paid_inr = v_new_paid,
      status = CASE WHEN v_new_paid >= v_bill.total_inr THEN 'paid' ELSE 'partially_paid' END
  WHERE id = v_bill.id;

  UPDATE public.bank_cash_accounts
  SET current_balance_inr = current_balance_inr - ROUND(p_amount_inr, 2)
  WHERE id = p_bank_account_id;

  INSERT INTO public.bank_transactions (
    branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no,
    source_type, source_id, journal_entry_id, created_by
  ) VALUES (
    v_bill.branch_id, p_bank_account_id, v_pay_date, 'vendor_payment', 'outflow', ROUND(p_amount_inr, 2),
    'Vendor Payment ' || v_vpay_num || ' (' || v_bill.bill_number || ')',
    COALESCE(p_reference_no, v_vpay_num), 'vendor_payment', v_vpay.id, v_je.id, (SELECT auth.uid())
  );

  RETURN v_vpay;
END;
$$;

-- 14l. Contra Bank / Cash Transfer Between Accounts (DR Target / CR Source)
CREATE OR REPLACE FUNCTION public.transfer_bank_cash_tx(
  p_from_account_id UUID,
  p_to_account_id UUID,
  p_amount_inr NUMERIC,
  p_transfer_date DATE,
  p_reference_no TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.journal_entries
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_from RECORD;
  v_to RECORD;
  v_acc RECORD;
  v_je public.journal_entries;
BEGIN
  IF NOT private.has_permission('finance.banking.manage') THEN
    RAISE EXCEPTION 'Missing permission for bank & cash transfers';
  END IF;

  IF p_from_account_id = p_to_account_id OR p_amount_inr <= 0 THEN
    RAISE EXCEPTION 'Select two distinct accounts and a positive amount';
  END IF;

  FOR v_acc IN
    SELECT * FROM public.bank_cash_accounts
    WHERE id IN (p_from_account_id, p_to_account_id)
    ORDER BY id ASC
    FOR UPDATE
  LOOP
    IF v_acc.id = p_from_account_id THEN v_from := v_acc;
    ELSIF v_acc.id = p_to_account_id THEN v_to := v_acc;
    END IF;
  END LOOP;

  IF v_from.id IS NULL OR v_to.id IS NULL THEN
    RAISE EXCEPTION 'Source or destination account not found';
  END IF;

  IF NOT private.can_access_branch(v_from.branch_id) OR NOT private.can_access_branch(v_to.branch_id) THEN
    RAISE EXCEPTION 'Branch access denied for bank transfer';
  END IF;

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, reference_no, status, posted_by, created_by
  ) VALUES (
    v_from.branch_id, p_transfer_date,
    'Contra Transfer: ' || v_from.name || ' -> ' || v_to.name || COALESCE(' (' || p_notes || ')', ''),
    'transfer', p_reference_no, 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
  VALUES
    (v_je.id, 1, v_to.gl_account_id, v_to.branch_id, ROUND(p_amount_inr, 2), 0, 'Transfer in: ' || v_to.name),
    (v_je.id, 2, v_from.gl_account_id, v_from.branch_id, 0, ROUND(p_amount_inr, 2), 'Transfer out: ' || v_from.name);

  UPDATE public.bank_cash_accounts SET current_balance_inr = current_balance_inr - ROUND(p_amount_inr, 2) WHERE id = v_from.id;
  UPDATE public.bank_cash_accounts SET current_balance_inr = current_balance_inr + ROUND(p_amount_inr, 2) WHERE id = v_to.id;

  INSERT INTO public.bank_transactions (
    branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no,
    source_type, source_id, journal_entry_id, created_by
  ) VALUES
    (v_from.branch_id, v_from.id, p_transfer_date, 'transfer_out', 'outflow', ROUND(p_amount_inr, 2), 'Transfer out to ' || v_to.name, p_reference_no, 'transfer', v_je.id, v_je.id, (SELECT auth.uid())),
    (v_to.branch_id, v_to.id, p_transfer_date, 'transfer_in', 'inflow', ROUND(p_amount_inr, 2), 'Transfer in from ' || v_from.name, p_reference_no, 'transfer', v_je.id, v_je.id, (SELECT auth.uid()));

  RETURN v_je;
END;
$$;
