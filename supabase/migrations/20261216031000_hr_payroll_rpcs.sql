-- Migration 0016 (Milestone 5): Transactional HR & Payroll-Finance RPCs (SECURITY INVOKER)
-- 12. Transactional HR & Payroll-Finance RPCs (SECURITY INVOKER)

-- 12a. Provision Annual Leave Quotas for an Employee
CREATE OR REPLACE FUNCTION public.provision_employee_leave_balances(
  p_employee_id UUID,
  p_year INTEGER DEFAULT EXTRACT(YEAR FROM timezone('Asia/Kolkata', now()))::integer
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.leave_balances (employee_id, leave_type_id, year, allocated_days, used_days)
  SELECT p_employee_id, lt.id, p_year, lt.annual_quota_days, 0
  FROM public.leave_types lt
  WHERE lt.is_active = true
  ON CONFLICT (employee_id, leave_type_id, year) DO NOTHING;
END;
$$;

-- 12b. Staff Clock-In / Clock-Out with Shift Late / Early Exit / Overtime Metrics
CREATE OR REPLACE FUNCTION public.clock_staff_attendance_tx(
  p_employee_id UUID,
  p_attendance_date DATE,
  p_mode TEXT,
  p_timestamp TIMESTAMPTZ DEFAULT now(),
  p_notes TEXT DEFAULT NULL
)
RETURNS public.staff_attendance
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_emp RECORD;
  v_shift RECORD;
  v_existing RECORD;
  v_in TIMESTAMPTZ;
  v_out TIMESTAMPTZ;
  v_work_mins INTEGER := 0;
  v_late_mins INTEGER := 0;
  v_early_mins INTEGER := 0;
  v_ot_mins INTEGER := 0;
  v_shift_start TIMESTAMPTZ;
  v_shift_end TIMESTAMPTZ;
  v_expected_mins INTEGER := 480;
  v_result public.staff_attendance;
BEGIN
  SELECT id, branch_id, shift_id, profile_id INTO v_emp
  FROM public.employees WHERE id = p_employee_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Employee not found';
  END IF;

  IF NOT (
    (private.has_permission('hr.attendance.manage') AND private.can_access_branch(v_emp.branch_id))
    OR (private.has_permission('hr.attendance.self') AND v_emp.profile_id = (SELECT auth.uid()))
  ) THEN
    RAISE EXCEPTION 'Missing permission to log attendance for this employee';
  END IF;

  SELECT * INTO v_shift
  FROM public.work_shifts
  WHERE id = COALESCE(v_emp.shift_id, (SELECT id FROM public.work_shifts WHERE code = 'GEN' LIMIT 1));

  SELECT * INTO v_existing
  FROM public.staff_attendance
  WHERE employee_id = p_employee_id AND attendance_date = p_attendance_date
  FOR UPDATE;

  IF p_mode = 'check_in' THEN
    v_in := p_timestamp;
    v_out := v_existing.check_out;
  ELSIF p_mode = 'check_out' THEN
    IF NOT FOUND OR v_existing.check_in IS NULL THEN
      RAISE EXCEPTION 'Cannot check out before checking in for %', p_attendance_date;
    END IF;
    v_in := v_existing.check_in;
    v_out := p_timestamp;
  ELSE
    RAISE EXCEPTION 'Invalid clock mode: %', p_mode;
  END IF;

  IF v_shift.id IS NOT NULL THEN
    v_shift_start := ((p_attendance_date::text || ' ' || v_shift.start_time::text) || '+05:30')::timestamptz;
    v_shift_end := ((p_attendance_date::text || ' ' || v_shift.end_time::text) || '+05:30')::timestamptz;
    v_expected_mins := GREATEST((EXTRACT(EPOCH FROM (v_shift_end - v_shift_start)) / 60)::integer - v_shift.break_minutes, 60);

    IF v_in > (v_shift_start + (v_shift.grace_late_minutes || ' minutes')::interval) THEN
      v_late_mins := GREATEST(FLOOR(EXTRACT(EPOCH FROM (v_in - v_shift_start)) / 60)::integer, 0);
    END IF;

    IF v_out IS NOT NULL THEN
      v_work_mins := GREATEST(FLOOR(EXTRACT(EPOCH FROM (v_out - v_in)) / 60)::integer - COALESCE(v_shift.break_minutes, 0), 0);
      IF v_out < (v_shift_end - (v_shift.early_exit_grace_minutes || ' minutes')::interval) THEN
        v_early_mins := GREATEST(FLOOR(EXTRACT(EPOCH FROM (v_shift_end - v_out)) / 60)::integer, 0);
      END IF;
      IF v_work_mins > v_expected_mins THEN
        v_ot_mins := v_work_mins - v_expected_mins;
      END IF;
    END IF;
  ELSIF v_out IS NOT NULL THEN
    v_work_mins := GREATEST(FLOOR(EXTRACT(EPOCH FROM (v_out - v_in)) / 60)::integer, 0);
  END IF;

  INSERT INTO public.staff_attendance (
    employee_id, branch_id, shift_id, attendance_date, check_in, check_out,
    status, working_minutes, late_minutes, early_departure_minutes, overtime_minutes,
    notes, marked_by
  ) VALUES (
    p_employee_id, v_emp.branch_id, v_shift.id, p_attendance_date, v_in, v_out,
    CASE WHEN v_out IS NOT NULL AND v_work_mins < 240 THEN 'half_day' ELSE 'present' END,
    v_work_mins, v_late_mins, v_early_mins, v_ot_mins, p_notes, (SELECT auth.uid())
  )
  ON CONFLICT (employee_id, attendance_date)
  DO UPDATE SET
    check_in = EXCLUDED.check_in,
    check_out = EXCLUDED.check_out,
    status = EXCLUDED.status,
    working_minutes = EXCLUDED.working_minutes,
    late_minutes = EXCLUDED.late_minutes,
    early_departure_minutes = EXCLUDED.early_departure_minutes,
    overtime_minutes = EXCLUDED.overtime_minutes,
    notes = COALESCE(EXCLUDED.notes, public.staff_attendance.notes),
    marked_by = EXCLUDED.marked_by
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

-- 12c. Atomic Leave Approval / Rejection (Validates Balance & Updates Attendance Calendar)
CREATE OR REPLACE FUNCTION public.review_leave_request_tx(
  p_leave_request_id UUID,
  p_decision TEXT,
  p_review_notes TEXT DEFAULT NULL
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_req RECORD;
  v_bal RECORD;
  v_emp RECORD;
  v_shift RECORD;
  v_cur_date DATE;
  v_yr INTEGER;
  v_is_holiday BOOLEAN;
  v_is_off BOOLEAN;
  v_updated public.leave_requests;
BEGIN
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Leave review decision must be approved or rejected';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_leave_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Leave request not found';
  END IF;

  SELECT id, branch_id, shift_id INTO v_emp FROM public.employees WHERE id = v_req.employee_id;
  IF NOT (private.has_permission('hr.leave.approve') AND private.can_access_branch(v_emp.branch_id)) THEN
    RAISE EXCEPTION 'Missing permission or branch access to review leave requests';
  END IF;

  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending leave requests can be reviewed (current status: %)', v_req.status;
  END IF;

  IF p_decision = 'approved' THEN
    IF v_req.is_paid AND v_req.leave_type_id IS NOT NULL THEN
      v_yr := EXTRACT(YEAR FROM v_req.start_date)::integer;
      PERFORM public.provision_employee_leave_balances(v_req.employee_id, v_yr);

      SELECT * INTO v_bal
      FROM public.leave_balances
      WHERE employee_id = v_req.employee_id AND leave_type_id = v_req.leave_type_id AND year = v_yr
      FOR UPDATE;

      IF NOT FOUND OR v_bal.remaining_days < v_req.days_count THEN
        RAISE EXCEPTION 'Insufficient leave balance: requested % days, available % days', v_req.days_count, COALESCE(v_bal.remaining_days, 0);
      END IF;

      UPDATE public.leave_balances
      SET used_days = used_days + v_req.days_count
      WHERE id = v_bal.id;
    END IF;

    SELECT * INTO v_shift
    FROM public.work_shifts
    WHERE id = COALESCE(v_emp.shift_id, (SELECT id FROM public.work_shifts WHERE code = 'GEN' LIMIT 1));

    v_cur_date := v_req.start_date;
    WHILE v_cur_date <= v_req.end_date LOOP
      v_is_off := COALESCE(EXTRACT(DOW FROM v_cur_date)::integer = ANY(v_shift.weekly_off_days), EXTRACT(DOW FROM v_cur_date) = 0);
      SELECT EXISTS (
        SELECT 1 FROM public.hr_holidays h
        WHERE h.holiday_date = v_cur_date AND h.is_active = true AND (h.branch_id IS NULL OR h.branch_id = v_emp.branch_id)
      ) INTO v_is_holiday;

      IF NOT v_is_off AND NOT v_is_holiday THEN
        INSERT INTO public.staff_attendance (
          employee_id, branch_id, shift_id, attendance_date, status, notes, marked_by
        ) VALUES (
          v_req.employee_id, v_emp.branch_id, v_shift.id, v_cur_date, 'on_leave',
          'Approved ' || v_req.leave_type || ' leave', (SELECT auth.uid())
        )
        ON CONFLICT (employee_id, attendance_date)
        DO UPDATE SET status = 'on_leave', notes = EXCLUDED.notes, marked_by = EXCLUDED.marked_by;
      END IF;

      v_cur_date := v_cur_date + 1;
    END LOOP;
  END IF;

  UPDATE public.leave_requests
  SET status = p_decision,
      reviewed_by = (SELECT auth.uid()),
      reviewed_at = timezone('utc', now()),
      review_notes = p_review_notes
  WHERE id = v_req.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 12d. Atomic Salary Advance Disbursement (DR 1410 / CR Bank + Bank Transaction)
CREATE OR REPLACE FUNCTION public.disburse_salary_advance_tx(
  p_advance_id UUID,
  p_bank_account_id UUID
)
RETURNS public.salary_advances
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_adv RECORD;
  v_emp RECORD;
  v_bank RECORD;
  v_je public.journal_entries;
  v_updated public.salary_advances;
BEGIN
  SELECT * INTO v_adv FROM public.salary_advances WHERE id = p_advance_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_adv.branch_id) THEN
    RAISE EXCEPTION 'Salary advance not found or branch access denied';
  END IF;

  IF NOT (private.has_permission('hr.salary.manage') OR private.has_permission('hr.payroll.approve')) THEN
    RAISE EXCEPTION 'Missing permission to approve salary advances';
  END IF;

  IF v_adv.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending salary advances can be disbursed';
  END IF;

  SELECT id, COALESCE(full_name, employee_code) AS emp_name INTO v_emp FROM public.employees WHERE id = v_adv.employee_id;
  SELECT id, branch_id, gl_account_id, name, is_active INTO v_bank
  FROM public.bank_cash_accounts WHERE id = p_bank_account_id FOR UPDATE;

  IF NOT FOUND OR NOT v_bank.is_active OR NOT private.can_access_branch(v_bank.branch_id) THEN
    RAISE EXCEPTION 'Disbursement bank/cash account not found or branch access denied';
  END IF;

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, source_id, reference_no, status, posted_by, created_by
  ) VALUES (
    v_adv.branch_id, v_adv.request_date,
    'Salary Advance ' || v_adv.advance_number || ' — ' || v_emp.emp_name,
    'salary_advance', v_adv.id, v_adv.advance_number, 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
  VALUES
    (v_je.id, 1, private.coa_id('1410'), v_adv.branch_id, v_adv.amount_inr, 0, 'Staff Advance Receivable (' || v_adv.advance_number || ')'),
    (v_je.id, 2, v_bank.gl_account_id, v_adv.branch_id, 0, v_adv.amount_inr, 'Disbursed from ' || v_bank.name);

  UPDATE public.bank_cash_accounts
  SET current_balance_inr = current_balance_inr - v_adv.amount_inr
  WHERE id = p_bank_account_id;

  INSERT INTO public.bank_transactions (
    branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no,
    source_type, source_id, journal_entry_id, created_by
  ) VALUES (
    v_adv.branch_id, p_bank_account_id, v_adv.request_date, 'salary_advance', 'outflow', v_adv.amount_inr,
    'Salary Advance ' || v_adv.advance_number || ' — ' || v_emp.emp_name,
    v_adv.advance_number, 'salary_advance', v_adv.id, v_je.id, (SELECT auth.uid())
  );

  UPDATE public.salary_advances
  SET status = 'approved',
      bank_account_id = p_bank_account_id,
      journal_entry_id = v_je.id,
      approved_by = (SELECT auth.uid()),
      approved_at = timezone('utc', now())
  WHERE id = v_adv.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 12e. Atomic Employee Reimbursement Direct Payout (DR 5210 / CR Bank + Bank Transaction)
CREATE OR REPLACE FUNCTION public.pay_reimbursement_tx(
  p_reimbursement_id UUID,
  p_bank_account_id UUID,
  p_pay_date DATE DEFAULT NULL
)
RETURNS public.employee_reimbursements
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_rmb RECORD;
  v_emp RECORD;
  v_bank RECORD;
  v_pdate DATE := COALESCE(p_pay_date, (timezone('Asia/Kolkata', now()))::date);
  v_je public.journal_entries;
  v_updated public.employee_reimbursements;
BEGIN
  IF NOT private.has_permission('hr.reimbursements.approve') THEN
    RAISE EXCEPTION 'Missing permission to approve & pay reimbursements';
  END IF;

  SELECT * INTO v_rmb FROM public.employee_reimbursements WHERE id = p_reimbursement_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_rmb.branch_id) THEN
    RAISE EXCEPTION 'Reimbursement claim not found or branch access denied';
  END IF;

  IF v_rmb.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'Reimbursement claim % is already %', v_rmb.claim_number, v_rmb.status;
  END IF;

  SELECT id, COALESCE(full_name, employee_code) AS emp_name INTO v_emp FROM public.employees WHERE id = v_rmb.employee_id;
  SELECT id, branch_id, gl_account_id, name, is_active INTO v_bank
  FROM public.bank_cash_accounts WHERE id = p_bank_account_id FOR UPDATE;

  IF NOT FOUND OR NOT v_bank.is_active OR NOT private.can_access_branch(v_bank.branch_id) THEN
    RAISE EXCEPTION 'Payout bank/cash account not found or branch access denied';
  END IF;

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, source_id, reference_no, status, posted_by, created_by
  ) VALUES (
    v_rmb.branch_id, v_pdate,
    'Reimbursement ' || v_rmb.claim_number || ' — ' || v_emp.emp_name || ': ' || v_rmb.title,
    'reimbursement', v_rmb.id, v_rmb.claim_number, 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
  VALUES
    (v_je.id, 1, private.coa_id('5210'), v_rmb.branch_id, v_rmb.amount_inr, 0, v_rmb.title),
    (v_je.id, 2, v_bank.gl_account_id, v_rmb.branch_id, 0, v_rmb.amount_inr, 'Paid from ' || v_bank.name);

  UPDATE public.bank_cash_accounts
  SET current_balance_inr = current_balance_inr - v_rmb.amount_inr
  WHERE id = p_bank_account_id;

  INSERT INTO public.bank_transactions (
    branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no,
    source_type, source_id, journal_entry_id, created_by
  ) VALUES (
    v_rmb.branch_id, p_bank_account_id, v_pdate, 'reimbursement', 'outflow', v_rmb.amount_inr,
    'Reimbursement ' || v_rmb.claim_number || ' — ' || v_emp.emp_name,
    v_rmb.claim_number, 'reimbursement', v_rmb.id, v_je.id, (SELECT auth.uid())
  );

  UPDATE public.employee_reimbursements
  SET status = 'paid',
      bank_account_id = p_bank_account_id,
      journal_entry_id = v_je.id,
      approved_by = COALESCE(approved_by, (SELECT auth.uid())),
      approved_at = COALESCE(approved_at, timezone('utc', now())),
      paid_at = timezone('utc', now())
  WHERE id = v_rmb.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 12f. Generate Monthly Payroll Batch (Prorated LOP, Overtime, Advances, Approved Reimbursements -> Draft)
CREATE OR REPLACE FUNCTION public.generate_payroll_batch_tx(
  p_branch_id UUID,
  p_month_year TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.payroll_batches
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_batch public.payroll_batches;
  v_emp RECORD;
  v_ss RECORD;
  v_month_start DATE := to_date(p_month_year || '-01', 'YYYY-MM-DD');
  v_month_days INTEGER;
  v_lop_days NUMERIC(5, 1);
  v_paid_days NUMERIC(5, 1);
  v_prorate NUMERIC(8, 6);
  v_basic NUMERIC(12, 2);
  v_hra NUMERIC(12, 2);
  v_other_allow NUMERIC(12, 2);
  v_ot_mins INTEGER;
  v_ot_pay NUMERIC(12, 2);
  v_reimb_inr NUMERIC(12, 2);
  v_adv_inr NUMERIC(12, 2);
  v_lop_ded NUMERIC(12, 2);
  v_pf NUMERIC(12, 2);
  v_pt NUMERIC(12, 2);
  v_tds NUMERIC(12, 2);
  v_other_ded NUMERIC(12, 2);
  v_allowances NUMERIC(12, 2);
  v_deductions NUMERIC(12, 2);
  v_total_gross NUMERIC(14, 2) := 0;
  v_total_ded NUMERIC(14, 2) := 0;
  v_total_net NUMERIC(14, 2) := 0;
  v_count INTEGER := 0;
BEGIN
  IF NOT (private.has_permission('hr.payroll.manage') OR private.has_permission('hr:payroll_manage')) THEN
    RAISE EXCEPTION 'Missing permission to generate payroll batch';
  END IF;

  IF NOT private.can_access_branch(p_branch_id) THEN
    RAISE EXCEPTION 'Branch access denied for payroll batch';
  END IF;

  v_month_days := EXTRACT(DAY FROM (v_month_start + INTERVAL '1 month - 1 day'))::integer;

  INSERT INTO public.payroll_batches (
    branch_id, month_year, status, notes, created_by
  ) VALUES (
    p_branch_id, p_month_year, 'draft', p_notes, (SELECT auth.uid())
  )
  RETURNING * INTO v_batch;

  FOR v_emp IN
    SELECT e.id, COALESCE(e.full_name, e.employee_code) AS emp_name, e.base_salary_inr
    FROM public.employees e
    WHERE e.branch_id = p_branch_id
      AND e.status IN ('active', 'probation', 'on_leave')
      AND e.joining_date <= (v_month_start + INTERVAL '1 month - 1 day')::date
    ORDER BY e.employee_code ASC
  LOOP
    SELECT * INTO v_ss
    FROM public.salary_structures
    WHERE employee_id = v_emp.id AND is_active = true
    LIMIT 1;

    -- Count LOP: absent days + half_days * 0.5 + approved unpaid leave days not yet in attendance
    SELECT
      COALESCE(SUM(CASE WHEN sa.status = 'absent' THEN 1.0 WHEN sa.status = 'half_day' THEN 0.5 ELSE 0 END), 0),
      COALESCE(SUM(sa.overtime_minutes), 0)::integer
    INTO v_lop_days, v_ot_mins
    FROM public.staff_attendance sa
    WHERE sa.employee_id = v_emp.id
      AND to_char(sa.attendance_date, 'YYYY-MM') = p_month_year;

    -- Also count approved unpaid leaves marked as on_leave in this month
    v_lop_days := v_lop_days + COALESCE((
      SELECT COUNT(*)
      FROM public.staff_attendance sa
      JOIN public.leave_requests lr ON lr.employee_id = sa.employee_id
        AND sa.attendance_date BETWEEN lr.start_date AND lr.end_date
        AND lr.status = 'approved'
        AND lr.is_paid = false
      WHERE sa.employee_id = v_emp.id
        AND sa.status = 'on_leave'
        AND to_char(sa.attendance_date, 'YYYY-MM') = p_month_year
    ), 0);

    v_lop_days := LEAST(v_lop_days, v_month_days);
    v_paid_days := GREATEST(v_month_days - v_lop_days, 0);
    v_prorate := v_paid_days / v_month_days;

    IF v_ss.id IS NOT NULL THEN
      v_basic := ROUND(v_ss.basic_inr * v_prorate, 2);
      v_hra := ROUND(v_ss.hra_inr * v_prorate, 2);
      v_other_allow := ROUND((v_ss.conveyance_inr + v_ss.special_allowance_inr) * v_prorate, 2);
      v_lop_ded := ROUND((v_ss.gross_salary_inr) - (v_basic + v_hra + v_other_allow), 2);
      v_pf := CASE WHEN v_paid_days > 0 THEN v_ss.pf_employee_inr ELSE 0 END;
      v_pt := CASE WHEN v_paid_days > 0 THEN v_ss.pt_inr ELSE 0 END;
      v_tds := CASE WHEN v_paid_days > 0 THEN v_ss.tds_inr ELSE 0 END;
      v_other_ded := CASE WHEN v_paid_days > 0 THEN v_ss.other_deductions_inr ELSE 0 END;
    ELSE
      v_basic := ROUND(v_emp.base_salary_inr * v_prorate, 2);
      v_hra := 0;
      v_other_allow := 0;
      v_lop_ded := ROUND(v_emp.base_salary_inr - v_basic, 2);
      v_pf := 0;
      v_pt := 0;
      v_tds := 0;
      v_other_ded := 0;
    END IF;

    -- Hourly overtime calculation (monthly gross / 240 * hours)
    v_ot_pay := ROUND(((COALESCE(v_ss.gross_salary_inr, v_emp.base_salary_inr) / 240.0) * (v_ot_mins / 60.0)), 2);

    -- Sum approved unpaid reimbursements not yet attached to a payroll batch
    SELECT COALESCE(SUM(r.amount_inr), 0) INTO v_reimb_inr
    FROM public.employee_reimbursements r
    WHERE r.employee_id = v_emp.id
      AND r.status = 'approved'
      AND r.payroll_batch_id IS NULL;

    -- Monthly installment advance recovery capped safely so net pay stays non-negative
    SELECT COALESCE(SUM(LEAST(sa.monthly_installment_inr, sa.balance_inr)), 0) INTO v_adv_inr
    FROM public.salary_advances sa
    WHERE sa.employee_id = v_emp.id
      AND sa.status IN ('approved', 'partially_recovered')
      AND sa.balance_inr > 0;

    v_allowances := v_hra + v_other_allow + v_ot_pay + v_reimb_inr;
    v_adv_inr := LEAST(v_adv_inr, GREATEST((v_basic + v_allowances) - (v_pf + v_pt + v_tds + v_other_ded), 0));
    v_deductions := v_pf + v_pt + v_tds + v_adv_inr + v_other_ded;

    IF v_deductions > (v_basic + v_allowances) THEN
      v_deductions := v_basic + v_allowances;
      v_pf := LEAST(v_pf, v_deductions);
      v_pt := LEAST(v_pt, GREATEST(v_deductions - v_pf, 0));
      v_tds := LEAST(v_tds, GREATEST(v_deductions - v_pf - v_pt, 0));
      v_other_ded := LEAST(v_other_ded, GREATEST(v_deductions - v_pf - v_pt - v_tds, 0));
    END IF;

    INSERT INTO public.payroll_runs (
      employee_id, branch_id, payroll_batch_id, month_year,
      working_days, paid_days, lop_days,
      basic_inr, hra_inr, other_allowances_inr, incentives_inr, overtime_pay_inr, reimbursements_inr,
      allowances_inr, lop_deduction_inr, pf_deduction_inr, pt_deduction_inr, tds_deduction_inr,
      advance_deduction_inr, other_deductions_inr, deductions_inr, status, processed_by
    ) VALUES (
      v_emp.id, p_branch_id, v_batch.id, p_month_year,
      v_month_days, v_paid_days, v_lop_days,
      v_basic, v_hra, v_other_allow, 0, v_ot_pay, v_reimb_inr,
      v_allowances, v_lop_ded, v_pf, v_pt, v_tds,
      v_adv_inr, v_other_ded, v_deductions, 'draft', (SELECT auth.uid())
    );

    -- Tentatively link approved reimbursements into this batch so double-payout cannot happen
    IF v_reimb_inr > 0 THEN
      UPDATE public.employee_reimbursements
      SET payroll_batch_id = v_batch.id
      WHERE employee_id = v_emp.id AND status = 'approved' AND payroll_batch_id IS NULL;
    END IF;

    v_count := v_count + 1;
    v_total_gross := v_total_gross + v_basic + v_allowances;
    v_total_ded := v_total_ded + v_deductions;
    v_total_net := v_total_net + (v_basic + v_allowances - v_deductions);
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'No active employees eligible for payroll in selected branch for %', p_month_year;
  END IF;

  UPDATE public.payroll_batches
  SET employee_count = v_count,
      total_gross_inr = v_total_gross,
      total_deductions_inr = v_total_ded,
      total_net_pay_inr = v_total_net
  WHERE id = v_batch.id
  RETURNING * INTO v_batch;

  RETURN v_batch;
END;
$$;

-- 12g. Approve Payroll Batch & Accrue Exact Double-Entry GL Voucher
CREATE OR REPLACE FUNCTION public.approve_payroll_batch_tx(
  p_batch_id UUID,
  p_accrual_date DATE DEFAULT NULL
)
RETURNS public.payroll_batches
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_batch RECORD;
  v_date DATE := COALESCE(p_accrual_date, (timezone('Asia/Kolkata', now()))::date);
  v_je public.journal_entries;
  v_sums RECORD;
  v_line_no INTEGER := 0;
  v_adv RECORD;
  v_run RECORD;
  v_rem_adv NUMERIC(12, 2);
  v_take_adv NUMERIC(12, 2);
  v_updated public.payroll_batches;
BEGIN
  IF NOT private.has_permission('hr.payroll.approve') THEN
    RAISE EXCEPTION 'Missing permission to approve payroll batches';
  END IF;

  SELECT * INTO v_batch FROM public.payroll_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_batch.branch_id) THEN
    RAISE EXCEPTION 'Payroll batch not found or branch access denied';
  END IF;

  IF v_batch.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft payroll batches can be approved (current: %)', v_batch.status;
  END IF;

  SELECT
    COALESCE(SUM(basic_inr + hra_inr + other_allowances_inr), 0)::numeric(14, 2) AS salary_exp,
    COALESCE(SUM(incentives_inr + overtime_pay_inr), 0)::numeric(14, 2) AS incentive_exp,
    COALESCE(SUM(reimbursements_inr), 0)::numeric(14, 2) AS reimb_exp,
    COALESCE(SUM(pf_deduction_inr + pt_deduction_inr + other_deductions_inr), 0)::numeric(14, 2) AS stat_payable,
    COALESCE(SUM(tds_deduction_inr), 0)::numeric(14, 2) AS tds_payable,
    COALESCE(SUM(advance_deduction_inr), 0)::numeric(14, 2) AS adv_recovery,
    COALESCE(SUM(net_pay_inr), 0)::numeric(14, 2) AS net_and_other_payable,
    COALESCE(SUM(basic_inr + allowances_inr), 0)::numeric(14, 2) AS gross_total,
    COALESCE(SUM(deductions_inr), 0)::numeric(14, 2) AS ded_total,
    COALESCE(SUM(net_pay_inr), 0)::numeric(14, 2) AS net_total
  INTO v_sums
  FROM public.payroll_runs
  WHERE payroll_batch_id = p_batch_id;

  IF v_sums.gross_total <= 0 THEN
    RAISE EXCEPTION 'Payroll batch gross earnings must exceed zero before posting';
  END IF;

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, source_id, reference_no, status, posted_by, created_by
  ) VALUES (
    v_batch.branch_id, v_date,
    'Payroll Accrual ' || v_batch.batch_number || ' (' || v_batch.month_year || ')',
    'payroll_accrual', v_batch.id, v_batch.batch_number, 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  IF v_sums.salary_exp > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
    VALUES (v_je.id, v_line_no, private.coa_id('5200'), v_batch.branch_id, v_sums.salary_exp, 0, 'Staff Salaries & Allowances (' || v_batch.month_year || ')');
  END IF;
  IF v_sums.incentive_exp > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
    VALUES (v_je.id, v_line_no, private.coa_id('5220'), v_batch.branch_id, v_sums.incentive_exp, 0, 'Incentives & Overtime (' || v_batch.month_year || ')');
  END IF;
  IF v_sums.reimb_exp > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
    VALUES (v_je.id, v_line_no, private.coa_id('5210'), v_batch.branch_id, v_sums.reimb_exp, 0, 'Payroll Reimbursements (' || v_batch.month_year || ')');
  END IF;

  IF v_sums.stat_payable > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
    VALUES (v_je.id, v_line_no, private.coa_id('2210'), v_batch.branch_id, 0, v_sums.stat_payable, 'PF & PT Statutory Payable (' || v_batch.month_year || ')');
  END IF;
  IF v_sums.tds_payable > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
    VALUES (v_je.id, v_line_no, private.coa_id('2220'), v_batch.branch_id, 0, v_sums.tds_payable, 'TDS Payable on Salaries (' || v_batch.month_year || ')');
  END IF;
  IF v_sums.adv_recovery > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
    VALUES (v_je.id, v_line_no, private.coa_id('1410'), v_batch.branch_id, 0, v_sums.adv_recovery, 'Salary Advance Recovery (' || v_batch.month_year || ')');

    FOR v_run IN
      SELECT employee_id, advance_deduction_inr FROM public.payroll_runs
      WHERE payroll_batch_id = p_batch_id AND advance_deduction_inr > 0
    LOOP
      v_rem_adv := v_run.advance_deduction_inr;
      FOR v_adv IN
        SELECT * FROM public.salary_advances
        WHERE employee_id = v_run.employee_id AND status IN ('approved', 'partially_recovered') AND balance_inr > 0
        ORDER BY request_date ASC
        FOR UPDATE
      LOOP
        EXIT WHEN v_rem_adv <= 0;
        v_take_adv := LEAST(v_adv.balance_inr, v_rem_adv);
        v_rem_adv := v_rem_adv - v_take_adv;
        UPDATE public.salary_advances
        SET recovered_inr = recovered_inr + v_take_adv,
            status = CASE WHEN (recovered_inr + v_take_adv) >= amount_inr THEN 'recovered' ELSE 'partially_recovered' END
        WHERE id = v_adv.id;
      END LOOP;
    END LOOP;
  END IF;

  IF v_sums.net_and_other_payable > 0 THEN
    v_line_no := v_line_no + 1;
    INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
    VALUES (v_je.id, v_line_no, private.coa_id('2200'), v_batch.branch_id, 0, v_sums.net_and_other_payable, 'Accrued Net Salaries Payable (' || v_batch.month_year || ')');
  END IF;

  UPDATE public.payroll_runs
  SET status = 'approved',
      accrual_journal_entry_id = v_je.id
  WHERE payroll_batch_id = p_batch_id;

  UPDATE public.payroll_batches
  SET status = 'approved',
      total_gross_inr = v_sums.gross_total,
      total_deductions_inr = v_sums.ded_total,
      total_net_pay_inr = v_sums.net_total,
      accrual_journal_entry_id = v_je.id,
      approved_by = (SELECT auth.uid()),
      approved_at = timezone('utc', now())
  WHERE id = p_batch_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 12h. Disburse Approved Payroll Batch (DR 2200 Accrued Salaries / CR Bank + Bank Transaction Reconciliation)
CREATE OR REPLACE FUNCTION public.pay_payroll_batch_tx(
  p_batch_id UUID,
  p_bank_account_id UUID,
  p_paid_on DATE DEFAULT NULL,
  p_payment_reference TEXT DEFAULT NULL
)
RETURNS public.payroll_batches
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_batch RECORD;
  v_bank RECORD;
  v_pay_date DATE := COALESCE(p_paid_on, (timezone('Asia/Kolkata', now()))::date);
  v_je public.journal_entries;
  v_updated public.payroll_batches;
  v_payable NUMERIC(14, 2);
BEGIN
  IF NOT private.has_permission('hr.payroll.approve') THEN
    RAISE EXCEPTION 'Missing permission to disburse payroll payments';
  END IF;

  SELECT * INTO v_batch FROM public.payroll_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_batch.branch_id) THEN
    RAISE EXCEPTION 'Payroll batch not found or branch access denied';
  END IF;

  IF v_batch.status <> 'approved' THEN
    RAISE EXCEPTION 'Payroll batch must be approved before payment (current: %)', v_batch.status;
  END IF;

  SELECT id, branch_id, gl_account_id, name, is_active INTO v_bank
  FROM public.bank_cash_accounts WHERE id = p_bank_account_id FOR UPDATE;

  IF NOT FOUND OR NOT v_bank.is_active OR NOT private.can_access_branch(v_bank.branch_id) THEN
    RAISE EXCEPTION 'Disbursement bank/cash account not found or branch access denied';
  END IF;

  SELECT COALESCE(SUM(net_pay_inr), 0)::numeric(14, 2)
  INTO v_payable
  FROM public.payroll_runs
  WHERE payroll_batch_id = p_batch_id;

  IF v_payable <= 0 THEN
    RAISE EXCEPTION 'Net salary payable must be greater than zero';
  END IF;

  INSERT INTO public.journal_entries (
    branch_id, entry_date, description, source_type, source_id, reference_no, status, posted_by, created_by
  ) VALUES (
    v_batch.branch_id, v_pay_date,
    'Payroll Payout ' || v_batch.batch_number || ' (' || v_batch.month_year || ')',
    'payroll_payment', v_batch.id, COALESCE(p_payment_reference, v_batch.batch_number), 'posted', (SELECT auth.uid()), (SELECT auth.uid())
  )
  RETURNING * INTO v_je;

  INSERT INTO public.journal_lines (journal_entry_id, line_no, account_id, branch_id, debit_inr, credit_inr, description)
  VALUES
    (v_je.id, 1, private.coa_id('2200'), v_batch.branch_id, v_payable, 0, 'Settle Net Salaries Payable (' || v_batch.batch_number || ')'),
    (v_je.id, 2, v_bank.gl_account_id, v_batch.branch_id, 0, v_payable, 'Salary Bank Disbursement from ' || v_bank.name);

  UPDATE public.bank_cash_accounts
  SET current_balance_inr = current_balance_inr - v_payable
  WHERE id = p_bank_account_id;

  INSERT INTO public.bank_transactions (
    branch_id, bank_account_id, tx_date, tx_type, direction, amount_inr, description, reference_no,
    source_type, source_id, journal_entry_id, created_by
  ) VALUES (
    v_batch.branch_id, p_bank_account_id, v_pay_date, 'payroll_payment', 'outflow', v_payable,
    'Monthly Payroll Payout ' || v_batch.batch_number || ' (' || v_batch.month_year || ')',
    COALESCE(p_payment_reference, v_batch.batch_number), 'payroll_batch', v_batch.id, v_je.id, (SELECT auth.uid())
  );

  UPDATE public.employee_reimbursements
  SET status = 'paid',
      bank_account_id = p_bank_account_id,
      journal_entry_id = v_je.id,
      paid_at = timezone('utc', now())
  WHERE payroll_batch_id = p_batch_id AND status = 'approved';

  UPDATE public.payroll_runs
  SET status = 'paid',
      paid_on = v_pay_date,
      payment_reference = p_payment_reference,
      payout_journal_entry_id = v_je.id
  WHERE payroll_batch_id = p_batch_id;

  UPDATE public.payroll_batches
  SET status = 'paid',
      bank_account_id = p_bank_account_id,
      paid_on = v_pay_date,
      payment_reference = p_payment_reference,
      payout_journal_entry_id = v_je.id
  WHERE id = p_batch_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- 12i. Reverse Approved Payroll Batch (Unpaid -> Mirror GL Reversal & Detach Reimbursements/Advances)
CREATE OR REPLACE FUNCTION public.reverse_payroll_batch_tx(
  p_batch_id UUID,
  p_reason TEXT,
  p_reversal_date DATE DEFAULT NULL
)
RETURNS public.payroll_batches
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_batch RECORD;
  v_rdate DATE := COALESCE(p_reversal_date, (timezone('Asia/Kolkata', now()))::date);
  v_rev public.journal_entries;
  v_run RECORD;
  v_adv RECORD;
  v_rem NUMERIC(12, 2);
  v_give_back NUMERIC(12, 2);
  v_updated public.payroll_batches;
BEGIN
  IF NOT private.has_permission('hr.payroll.reverse') THEN
    RAISE EXCEPTION 'Missing permission to reverse payroll batches';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Reversal reason (minimum 3 characters) is required';
  END IF;

  SELECT * INTO v_batch FROM public.payroll_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND OR NOT private.can_access_branch(v_batch.branch_id) THEN
    RAISE EXCEPTION 'Payroll batch not found or branch access denied';
  END IF;

  IF v_batch.status <> 'approved' THEN
    RAISE EXCEPTION 'Only approved unpaid payroll batches can be reversed (current: %)', v_batch.status;
  END IF;

  IF v_batch.accrual_journal_entry_id IS NOT NULL THEN
    SELECT * INTO v_rev FROM public.reverse_journal_entry_tx(
      v_batch.accrual_journal_entry_id,
      v_rdate,
      'Reverse Payroll ' || v_batch.batch_number || ': ' || trim(p_reason)
    );
  END IF;

  -- Restore salary advance recoveries
  FOR v_run IN
    SELECT employee_id, advance_deduction_inr FROM public.payroll_runs
    WHERE payroll_batch_id = p_batch_id AND advance_deduction_inr > 0
  LOOP
    v_rem := v_run.advance_deduction_inr;
    FOR v_adv IN
      SELECT * FROM public.salary_advances
      WHERE employee_id = v_run.employee_id AND recovered_inr > 0
      ORDER BY request_date DESC
      FOR UPDATE
    LOOP
      EXIT WHEN v_rem <= 0;
      v_give_back := LEAST(v_adv.recovered_inr, v_rem);
      v_rem := v_rem - v_give_back;
      UPDATE public.salary_advances
      SET recovered_inr = recovered_inr - v_give_back,
          status = CASE WHEN (recovered_inr - v_give_back) <= 0 THEN 'approved' ELSE 'partially_recovered' END
      WHERE id = v_adv.id;
    END LOOP;
  END LOOP;

  -- Release un-settled payroll reimbursements so they remain claimable
  UPDATE public.employee_reimbursements
  SET payroll_batch_id = NULL
  WHERE payroll_batch_id = p_batch_id AND status = 'approved';

  UPDATE public.payroll_runs
  SET status = 'reversed'
  WHERE payroll_batch_id = p_batch_id;

  UPDATE public.payroll_batches
  SET status = 'reversed',
      reversal_journal_entry_id = v_rev.id,
      reversed_by = (SELECT auth.uid()),
      reversed_at = timezone('utc', now()),
      reversal_reason = trim(p_reason)
  WHERE id = p_batch_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;
