-- Migration 0014 (Milestone 4 Fix): Allow one-time attachment of source_id from NULL during atomic RPC posting
-- All accounting fields (branch_id, entry_date, description, source_type, reference_no, status) remain strictly immutable.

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
    -- Allow atomic RPCs to link source_id once immediately after creating the source document
    IF OLD.source_id IS NULL
       AND NEW.source_id IS NOT NULL
       AND NEW.status = OLD.status
       AND NEW.branch_id = OLD.branch_id
       AND NEW.entry_date = OLD.entry_date
       AND NEW.description = OLD.description
       AND NEW.source_type = OLD.source_type
       AND NEW.reference_no IS NOT DISTINCT FROM OLD.reference_no
       AND NEW.reversed_by_entry_id IS NOT DISTINCT FROM OLD.reversed_by_entry_id THEN
      RETURN NEW;
    END IF;

    -- Allow mirror reversal workflow to mark posted -> reversed once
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
