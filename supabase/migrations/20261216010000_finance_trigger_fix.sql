-- Migration 0013 (Milestone 4 Fix): Safe PL/pgSQL TG_OP/TG_TABLE_NAME branching in journal trigger functions
-- Fixes record "new" / "old" unassigned field errors across INSERT, UPDATE, and DELETE operations.

CREATE OR REPLACE FUNCTION private.journal_lines_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_je_id UUID;
  v_status TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_je_id := OLD.journal_entry_id;
  ELSE
    v_je_id := NEW.journal_entry_id;
  END IF;

  SELECT status INTO v_status
  FROM public.journal_entries
  WHERE id = v_je_id;

  IF v_status IN ('posted', 'reversed') THEN
    RAISE EXCEPTION 'Lines of a posted or reversed journal entry cannot be modified or deleted';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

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
  IF TG_TABLE_NAME = 'journal_entries' THEN
    IF TG_OP = 'DELETE' THEN
      v_entry_id := OLD.id;
    ELSE
      v_entry_id := NEW.id;
    END IF;
  ELSE
    IF TG_OP = 'DELETE' THEN
      v_entry_id := OLD.journal_entry_id;
    ELSE
      v_entry_id := NEW.journal_entry_id;
    END IF;
  END IF;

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
