-- Migration 0009 (Milestone 3): Complete Academics Management System
-- Forward-only, non-destructive migration preserving CRM student conversion and adding:
-- Strict Branch Security (super_admin/explicitly authorized admin cross-branch only; no unassigned auto-access),
-- Course Modules, Student Documents (+ private student-documents Storage bucket with branch RLS) & Activities,
-- Batch Transfers (deadlock-free multi-row locking), Enrollment Finance Compatibility & Overcapacity Locks,
-- Class Sessions, Bulk Attendance Upsert & Corrections Audit, Timetable Conflict Detection,
-- Assessments, Student Module Progress & Certificates.

-- 1. Branches & Strict Branch Isolation Helpers
CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_branches_updated_at
  BEFORE UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.branches (code, name, city) VALUES
  ('MAIN', 'EndowIT Main Campus', 'Bengaluru')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS can_access_all_branches BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_profiles_branch_id ON public.profiles(branch_id);

-- Backfill existing super_admin profiles with explicit multi-branch authorization.
-- All other roles (including admin unless explicitly authorized, team_manager, counselors, trainers, unassigned staff)
-- default to false and remain strictly scoped.
UPDATE public.profiles p
SET can_access_all_branches = true
FROM public.roles r
WHERE r.id = p.role_id
  AND r.slug = 'super_admin';

-- Prevent non-super_admin/non-admin roles (e.g., team_manager) from ever receiving cross-branch flag,
-- and prevent self-escalation by non-super_admin authenticated sessions.
CREATE OR REPLACE FUNCTION public.profiles_guard_branch_privilege()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target_role_slug TEXT;
  v_actor_role_slug TEXT;
BEGIN
  SELECT r.slug INTO v_target_role_slug
  FROM public.roles r
  WHERE r.id = NEW.role_id;

  IF v_target_role_slug NOT IN ('super_admin', 'admin') THEN
    NEW.can_access_all_branches := false;
  END IF;

  IF (SELECT auth.uid()) IS NOT NULL THEN
    v_actor_role_slug := private.current_role_slug();
    IF NEW.can_access_all_branches = true
       AND (TG_OP = 'INSERT' OR COALESCE(OLD.can_access_all_branches, false) = false)
       AND v_actor_role_slug <> 'super_admin' THEN
      RAISE EXCEPTION 'Only super_admin can grant multi-branch access';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_guard_branch_privilege ON public.profiles;
CREATE TRIGGER trg_profiles_guard_branch_privilege
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.profiles_guard_branch_privilege();

CREATE OR REPLACE FUNCTION private.has_all_branch_access()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.roles r ON r.id = p.role_id
    WHERE p.id = (SELECT auth.uid())
      AND p.is_active = true
      AND r.slug IN ('super_admin', 'admin')
      AND p.can_access_all_branches = true
  );
$$;

-- Strict branch-level isolation:
-- 1) Only super_admin / explicitly authorized admin (can_access_all_branches = true) may access multiple branches.
-- 2) team_manager and all branch staff remain strictly branch-scoped (p.branch_id = target_branch_id).
-- 3) Employees without a branch assignment (p.branch_id IS NULL) receive ZERO automatic cross-branch access.
CREATE OR REPLACE FUNCTION private.can_access_branch(target_branch_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.roles r ON r.id = p.role_id
    WHERE p.id = (SELECT auth.uid())
      AND p.is_active = true
      AND (
        (r.slug IN ('super_admin', 'admin') AND p.can_access_all_branches = true)
        OR (
          p.branch_id IS NOT NULL
          AND target_branch_id IS NOT NULL
          AND p.branch_id = target_branch_id
        )
      )
  );
$$;

-- 2. Course Enhancements & Course Modules
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'hybrid'
    CHECK (delivery_mode IN ('online', 'offline', 'hybrid')),
  ADD COLUMN IF NOT EXISTS syllabus_summary TEXT;

CREATE TABLE public.course_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  module_order INTEGER NOT NULL CHECK (module_order > 0),
  title TEXT NOT NULL,
  description TEXT,
  duration_hours NUMERIC(6, 2) NOT NULL DEFAULT 4 CHECK (duration_hours > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (course_id, module_order)
);

CREATE INDEX idx_course_modules_course ON public.course_modules(course_id, module_order);

CREATE TRIGGER trg_course_modules_updated_at
  BEFORE UPDATE ON public.course_modules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Student Enhancements, Documents & Activity History (Preserving CRM Conversion)
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS phone_normalized TEXT,
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS education_institution TEXT,
  ADD COLUMN IF NOT EXISTS passing_year INTEGER CHECK (passing_year IS NULL OR (passing_year BETWEEN 1970 AND 2040)),
  ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE public.students
  ALTER COLUMN student_code SET DEFAULT public.generate_student_code();

UPDATE public.students
SET phone_normalized = COALESCE(phone_normalized, public.normalize_indian_phone(phone));

CREATE OR REPLACE FUNCTION public.students_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_actor_branch UUID;
BEGIN
  NEW.phone_normalized := public.normalize_indian_phone(NEW.phone);

  IF NEW.student_code IS NULL OR length(trim(NEW.student_code)) = 0 THEN
    NEW.student_code := public.generate_student_code();
  END IF;

  IF NEW.branch_id IS NULL THEN
    SELECT p.branch_id INTO v_actor_branch
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid());

    IF v_actor_branch IS NOT NULL THEN
      NEW.branch_id := v_actor_branch;
    ELSIF private.has_all_branch_access() THEN
      SELECT id INTO NEW.branch_id FROM public.branches WHERE code = 'MAIN' LIMIT 1;
    END IF;
    -- Note: unassigned non-multi-branch employees keep NULL -> rejected by RLS WITH CHECK
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_students_before_write ON public.students;
CREATE TRIGGER trg_students_before_write
  BEFORE INSERT OR UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.students_before_write();

CREATE INDEX IF NOT EXISTS idx_students_branch_id ON public.students(branch_id);
CREATE INDEX IF NOT EXISTS idx_students_phone_normalized ON public.students(phone_normalized);

CREATE TABLE public.student_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL CHECK (document_type IN ('id_proof', 'marksheet', 'resume', 'photo', 'offer_letter', 'other')),
  title TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT,
  file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  -- Bind storage object ownership strictly to the owning student folder (<student_id>/<file>)
  CHECK (storage_path LIKE student_id::text || '/%')
);

CREATE INDEX idx_student_documents_student ON public.student_documents(student_id, created_at DESC);

CREATE TABLE public.student_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  activity_type TEXT NOT NULL CHECK (
    activity_type IN ('registered', 'converted_from_lead', 'enrolled', 'batch_transfer', 'document_uploaded', 'attendance', 'assessment', 'certificate', 'status_change', 'note', 'updated')
  ),
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_student_activities_student ON public.student_activities(student_id, created_at DESC);

-- Private storage bucket for student documents
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'student-documents',
  'student-documents',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 4. Batch Enhancements & Batch Transfers
CREATE SEQUENCE IF NOT EXISTS public.batch_code_seq START 1;

CREATE OR REPLACE FUNCTION public.generate_batch_code()
RETURNS TEXT
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT 'BCH-' || to_char(timezone('Asia/Kolkata', now()), 'YYYY') || '-' ||
         lpad(nextval('public.batch_code_seq')::text, 4, '0');
$$;

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT;

ALTER TABLE public.batches
  ALTER COLUMN code SET DEFAULT public.generate_batch_code();

CREATE OR REPLACE FUNCTION public.batches_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_actor_branch UUID;
BEGIN
  IF NEW.code IS NULL OR length(trim(NEW.code)) = 0 THEN
    NEW.code := public.generate_batch_code();
  END IF;

  IF NEW.branch_id IS NULL THEN
    SELECT p.branch_id INTO v_actor_branch
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid());

    IF v_actor_branch IS NOT NULL THEN
      NEW.branch_id := v_actor_branch;
    ELSIF private.has_all_branch_access() THEN
      SELECT id INTO NEW.branch_id FROM public.branches WHERE code = 'MAIN' LIMIT 1;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_batches_before_write ON public.batches;
CREATE TRIGGER trg_batches_before_write
  BEFORE INSERT OR UPDATE ON public.batches
  FOR EACH ROW EXECUTE FUNCTION public.batches_before_write();

CREATE INDEX IF NOT EXISTS idx_batches_branch_id ON public.batches(branch_id);

CREATE TABLE public.batch_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  from_batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  to_batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  reason TEXT,
  transferred_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (from_batch_id <> to_batch_id)
);

CREATE INDEX idx_batch_transfers_student ON public.batch_transfers(student_id, created_at DESC);
CREATE INDEX idx_batch_transfers_enrollment ON public.batch_transfers(enrollment_id);

-- 5. Enrollment Enhancements, Finance ERP Compatibility, History & Capacity Locks
ALTER TABLE public.enrollments
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS discount_reason TEXT,
  ADD COLUMN IF NOT EXISTS invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invoice_reference TEXT,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

-- Replace unconditional (student_id, batch_id) unique constraint with active-only partial index
-- so cancelled/dropped students can re-enroll later, while active duplicates remain blocked.
ALTER TABLE public.enrollments
  DROP CONSTRAINT IF EXISTS enrollments_student_id_batch_id_key,
  DROP CONSTRAINT IF EXISTS enrollments_status_check,
  DROP CONSTRAINT IF EXISTS enrollments_payment_status_check,
  DROP CONSTRAINT IF EXISTS enrollments_discount_le_total_check;

ALTER TABLE public.enrollments
  ADD CONSTRAINT enrollments_status_check
    CHECK (status IN ('active', 'completed', 'dropped', 'paused', 'cancelled')),
  ADD CONSTRAINT enrollments_payment_status_check
    CHECK (payment_status IN ('pending', 'unpaid', 'invoiced', 'partially_paid', 'paid', 'waived', 'refunded')),
  ADD CONSTRAINT enrollments_discount_le_total_check
    CHECK (discount_inr <= total_fee_inr);

CREATE UNIQUE INDEX IF NOT EXISTS uq_enrollments_active_student_batch
  ON public.enrollments(student_id, batch_id)
  WHERE status IN ('active', 'paused');

-- Prevent duplicate active enrollments in the same course
CREATE UNIQUE INDEX IF NOT EXISTS uq_enrollments_active_student_course
  ON public.enrollments(student_id, course_id)
  WHERE status IN ('active', 'paused') AND course_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_enrollments_course_id ON public.enrollments(course_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_invoice_id ON public.enrollments(invoice_id) WHERE invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_enrollments_payment_status ON public.enrollments(payment_status);

CREATE TABLE public.enrollment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('created', 'batch_transferred', 'paused', 'resumed', 'completed', 'cancelled', 'dropped', 'fee_updated')),
  old_data JSONB,
  new_data JSONB,
  reason TEXT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_enrollment_history_enrollment ON public.enrollment_history(enrollment_id, created_at DESC);

-- Concurrency-safe capacity, course match, and student/batch branch alignment trigger
CREATE OR REPLACE FUNCTION public.enrollments_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_batch RECORD;
  v_student RECORD;
  v_course_fee NUMERIC(12, 2);
  v_active_count INTEGER;
BEGIN
  SELECT id, course_id, branch_id, capacity, status INTO v_batch
  FROM public.batches
  WHERE id = NEW.batch_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target batch not found or access denied';
  END IF;

  SELECT id, branch_id INTO v_student
  FROM public.students
  WHERE id = NEW.student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found or access denied';
  END IF;

  IF v_student.branch_id IS DISTINCT FROM v_batch.branch_id AND NOT private.has_all_branch_access() THEN
    RAISE EXCEPTION 'Cannot enroll student across different branches';
  END IF;

  IF NEW.course_id IS NULL THEN
    NEW.course_id := v_batch.course_id;
  ELSIF NEW.course_id <> v_batch.course_id THEN
    RAISE EXCEPTION 'Selected batch does not belong to the selected course';
  END IF;

  IF NEW.total_fee_inr IS NULL THEN
    SELECT base_fee_inr INTO v_course_fee FROM public.courses WHERE id = NEW.course_id;
    NEW.total_fee_inr := COALESCE(v_course_fee, 0);
  END IF;

  IF COALESCE(NEW.discount_inr, 0) > NEW.total_fee_inr THEN
    RAISE EXCEPTION 'Discount amount cannot exceed course fee snapshot';
  END IF;

  IF NEW.status IN ('active', 'paused') AND (TG_OP = 'INSERT' OR OLD.batch_id IS DISTINCT FROM NEW.batch_id OR OLD.status NOT IN ('active', 'paused')) THEN
    IF v_batch.status = 'cancelled' THEN
      RAISE EXCEPTION 'Cannot enroll into a cancelled batch';
    END IF;

    SELECT COUNT(*)::int INTO v_active_count
    FROM public.enrollments e
    WHERE e.batch_id = NEW.batch_id
      AND e.status IN ('active', 'paused')
      AND (TG_OP = 'INSERT' OR e.id <> NEW.id);

    IF v_active_count >= v_batch.capacity THEN
      RAISE EXCEPTION 'Batch capacity (%) reached. No seats remaining.', v_batch.capacity;
    END IF;
  END IF;

  IF NEW.status = 'cancelled' AND NEW.cancelled_at IS NULL THEN
    NEW.cancelled_at := timezone('utc', now());
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enrollments_before_write ON public.enrollments;
CREATE TRIGGER trg_enrollments_before_write
  BEFORE INSERT OR UPDATE ON public.enrollments
  FOR EACH ROW EXECUTE FUNCTION public.enrollments_before_write();

-- 6. Timetable Management (Weekly Slots + Conflict Detection + Reschedules)
CREATE TABLE public.timetable_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  trainer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  branch_id UUID REFERENCES public.branches(id) ON DELETE RESTRICT,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  duration_minutes INTEGER GENERATED ALWAYS AS ((EXTRACT(EPOCH FROM (end_time - start_time)) / 60)::integer) STORED,
  delivery_mode TEXT NOT NULL DEFAULT 'offline' CHECK (delivery_mode IN ('online', 'offline', 'hybrid')),
  location_or_link TEXT NOT NULL,
  effective_from DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  effective_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_time > start_time),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE INDEX idx_timetable_slots_batch ON public.timetable_slots(batch_id, day_of_week, is_active);
CREATE INDEX idx_timetable_slots_trainer ON public.timetable_slots(trainer_id, day_of_week, is_active);
CREATE INDEX idx_timetable_slots_branch ON public.timetable_slots(branch_id);

CREATE TRIGGER trg_timetable_slots_updated_at
  BEFORE UPDATE ON public.timetable_slots
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Conflict detection + batch branch synchronization trigger
CREATE OR REPLACE FUNCTION public.check_timetable_slot_conflicts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_batch_branch UUID;
  v_conflict RECORD;
BEGIN
  SELECT branch_id INTO v_batch_branch FROM public.batches WHERE id = NEW.batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target batch not found or access denied';
  END IF;

  NEW.branch_id := v_batch_branch;

  IF NEW.is_active = false THEN
    RETURN NEW;
  END IF;

  SELECT ts.id, ts.batch_id, ts.trainer_id, ts.start_time, ts.end_time
  INTO v_conflict
  FROM public.timetable_slots ts
  WHERE ts.is_active = true
    AND ts.id <> NEW.id
    AND ts.day_of_week = NEW.day_of_week
    AND (ts.trainer_id = NEW.trainer_id OR ts.batch_id = NEW.batch_id)
    AND ts.start_time < NEW.end_time
    AND ts.end_time > NEW.start_time
    AND ts.effective_from <= COALESCE(NEW.effective_to, '9999-12-31'::date)
    AND COALESCE(ts.effective_to, '9999-12-31'::date) >= NEW.effective_from
  LIMIT 1;

  IF FOUND THEN
    IF v_conflict.trainer_id = NEW.trainer_id THEN
      RAISE EXCEPTION 'Trainer schedule conflict detected with an existing slot (% - %)', v_conflict.start_time, v_conflict.end_time;
    ELSE
      RAISE EXCEPTION 'Batch schedule conflict detected with an existing slot (% - %)', v_conflict.start_time, v_conflict.end_time;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_timetable_slots_conflict
  BEFORE INSERT OR UPDATE ON public.timetable_slots
  FOR EACH ROW EXECUTE FUNCTION public.check_timetable_slot_conflicts();

CREATE TABLE public.timetable_reschedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timetable_slot_id UUID NOT NULL REFERENCES public.timetable_slots(id) ON DELETE CASCADE,
  original_date DATE NOT NULL,
  new_date DATE NOT NULL,
  new_start_time TIME NOT NULL,
  new_end_time TIME NOT NULL,
  new_trainer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  new_location_or_link TEXT,
  reason TEXT NOT NULL,
  rescheduled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (new_end_time > new_start_time)
);

CREATE INDEX idx_timetable_reschedules_slot ON public.timetable_reschedules(timetable_slot_id, created_at DESC);

-- 7. Class Sessions & Attendance Enhancements + Corrections Audit
CREATE TABLE public.class_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  timetable_slot_id UUID REFERENCES public.timetable_slots(id) ON DELETE SET NULL,
  session_date DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  start_time TIME,
  end_time TIME,
  topic TEXT NOT NULL,
  trainer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  delivery_mode TEXT NOT NULL DEFAULT 'offline' CHECK (delivery_mode IN ('online', 'offline', 'hybrid')),
  location_or_link TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_class_sessions_batch_date ON public.class_sessions(batch_id, session_date DESC);
CREATE INDEX idx_class_sessions_trainer ON public.class_sessions(trainer_id, session_date DESC);

CREATE TRIGGER trg_class_sessions_updated_at
  BEFORE UPDATE ON public.class_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.student_attendance
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES public.class_sessions(id) ON DELETE CASCADE;

ALTER TABLE public.student_attendance
  DROP CONSTRAINT IF EXISTS student_attendance_status_check,
  DROP CONSTRAINT IF EXISTS student_attendance_enrollment_id_session_date_key;

ALTER TABLE public.student_attendance
  ADD CONSTRAINT student_attendance_status_check
    CHECK (status IN ('present', 'absent', 'late', 'leave', 'excused'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_attendance_session_enrollment
  ON public.student_attendance(session_id, enrollment_id)
  WHERE session_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_attendance_legacy_date
  ON public.student_attendance(enrollment_id, session_date)
  WHERE session_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_student_attendance_session ON public.student_attendance(session_id);

CREATE OR REPLACE FUNCTION public.student_attendance_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_session RECORD;
  v_enr_batch UUID;
BEGIN
  IF NEW.session_id IS NOT NULL THEN
    SELECT id, batch_id, session_date INTO v_session
    FROM public.class_sessions
    WHERE id = NEW.session_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Class session not found or access denied';
    END IF;

    NEW.batch_id := v_session.batch_id;
    NEW.session_date := v_session.session_date;
  END IF;

  SELECT batch_id INTO v_enr_batch
  FROM public.enrollments
  WHERE id = NEW.enrollment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enrollment not found or access denied';
  END IF;

  IF v_enr_batch <> NEW.batch_id THEN
    RAISE EXCEPTION 'Attendance enrollment does not belong to the target batch';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_student_attendance_before_write ON public.student_attendance;
CREATE TRIGGER trg_student_attendance_before_write
  BEFORE INSERT OR UPDATE ON public.student_attendance
  FOR EACH ROW EXECUTE FUNCTION public.student_attendance_before_write();

CREATE TABLE public.attendance_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID NOT NULL REFERENCES public.student_attendance(id) ON DELETE CASCADE,
  old_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  old_remarks TEXT,
  new_remarks TEXT,
  reason TEXT NOT NULL,
  corrected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_attendance_corrections_att ON public.attendance_corrections(attendance_id, created_at DESC);

-- 8. Assessments, Submissions, Student Module Progress & Certificates
CREATE TABLE public.assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  module_id UUID REFERENCES public.course_modules(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  assessment_type TEXT NOT NULL DEFAULT 'assignment' CHECK (assessment_type IN ('quiz', 'assignment', 'practical', 'project', 'final_exam')),
  max_marks NUMERIC(6, 2) NOT NULL CHECK (max_marks > 0),
  passing_marks NUMERIC(6, 2) NOT NULL CHECK (passing_marks >= 0 AND passing_marks <= max_marks),
  due_date DATE,
  instructions TEXT,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'closed')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_assessments_batch ON public.assessments(batch_id, created_at DESC);

CREATE TRIGGER trg_assessments_updated_at
  BEFORE UPDATE ON public.assessments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.assessment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  enrollment_id UUID REFERENCES public.enrollments(id) ON DELETE CASCADE,
  marks_obtained NUMERIC(6, 2) CHECK (marks_obtained IS NULL OR marks_obtained >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'graded', 'absent', 'retest')),
  feedback TEXT,
  submitted_at TIMESTAMPTZ,
  graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (assessment_id, student_id)
);

CREATE INDEX idx_assessment_submissions_student ON public.assessment_submissions(student_id);

CREATE TRIGGER trg_assessment_submissions_updated_at
  BEFORE UPDATE ON public.assessment_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.student_module_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  course_module_id UUID NOT NULL REFERENCES public.course_modules(id) ON DELETE CASCADE,
  is_completed BOOLEAN NOT NULL DEFAULT false,
  completed_at TIMESTAMPTZ,
  marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (enrollment_id, course_module_id)
);

CREATE TRIGGER trg_student_module_progress_updated_at
  BEFORE UPDATE ON public.student_module_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.student_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL UNIQUE REFERENCES public.enrollments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  certificate_number TEXT NOT NULL UNIQUE,
  issued_on DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  attendance_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  assessment_avg_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  module_completion_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'revoked')),
  issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- 9. Security Invoker Student Progress View
CREATE OR REPLACE VIEW public.student_progress_v
WITH (security_invoker = true) AS
SELECT
  e.id AS enrollment_id,
  e.student_id,
  s.student_code,
  s.full_name AS student_name,
  s.branch_id,
  e.batch_id,
  b.code AS batch_code,
  b.name AS batch_name,
  e.course_id,
  c.code AS course_code,
  c.title AS course_title,
  e.status AS enrollment_status,
  e.payment_status,
  e.net_fee_inr,
  COUNT(DISTINCT sa.id) AS attendance_marked_count,
  COUNT(DISTINCT sa.id) FILTER (WHERE sa.status IN ('present', 'late')) AS attendance_present_count,
  CASE
    WHEN COUNT(DISTINCT sa.id) > 0
      THEN ROUND((COUNT(DISTINCT sa.id) FILTER (WHERE sa.status IN ('present', 'late'))::numeric / COUNT(DISTINCT sa.id)::numeric) * 100, 2)
    ELSE 0::numeric(5, 2)
  END AS attendance_pct,
  (SELECT COUNT(*) FROM public.course_modules cm WHERE cm.course_id = e.course_id AND cm.is_active = true)::int AS total_modules,
  COUNT(DISTINCT smp.id) FILTER (WHERE smp.is_completed = true)::int AS completed_modules,
  CASE
    WHEN (SELECT COUNT(*) FROM public.course_modules cm WHERE cm.course_id = e.course_id AND cm.is_active = true) > 0
      THEN ROUND(
        (COUNT(DISTINCT smp.id) FILTER (WHERE smp.is_completed = true)::numeric
          / (SELECT COUNT(*) FROM public.course_modules cm WHERE cm.course_id = e.course_id AND cm.is_active = true)::numeric) * 100,
        2
      )
    ELSE 0::numeric(5, 2)
  END AS module_completion_pct,
  COALESCE(
    ROUND(
      AVG(
        CASE
          WHEN asub.status = 'graded' AND a.max_marks > 0
            THEN (asub.marks_obtained / a.max_marks) * 100
          ELSE NULL
        END
      ),
      2
    ),
    0::numeric(5, 2)
  ) AS assessment_avg_pct,
  EXISTS (
    SELECT 1 FROM public.student_certificates sc WHERE sc.enrollment_id = e.id AND sc.status = 'issued'
  ) AS has_certificate
FROM public.enrollments e
JOIN public.students s ON s.id = e.student_id
JOIN public.batches b ON b.id = e.batch_id
JOIN public.courses c ON c.id = e.course_id
LEFT JOIN public.student_attendance sa ON sa.enrollment_id = e.id
LEFT JOIN public.student_module_progress smp ON smp.enrollment_id = e.id
LEFT JOIN public.assessments a ON a.batch_id = e.batch_id
LEFT JOIN public.assessment_submissions asub ON asub.assessment_id = a.id AND asub.student_id = e.student_id
GROUP BY e.id, s.student_code, s.full_name, s.branch_id, b.code, b.name, c.code, c.title;

-- 10. RBAC Permissions (16 new dot-delimited Academics permissions; existing role identifiers reused)
INSERT INTO public.permissions (module, action, code, description) VALUES
  ('academics', 'courses.view', 'academics.courses.view', 'View courses and syllabus modules'),
  ('academics', 'courses.manage', 'academics.courses.manage', 'Create and edit courses and syllabus modules'),
  ('academics', 'students.view', 'academics.students.view', 'View student profiles and documents'),
  ('academics', 'students.manage', 'academics.students.manage', 'Register and edit students and documents'),
  ('academics', 'batches.view', 'academics.batches.view', 'View batches and transfer history'),
  ('academics', 'batches.manage', 'academics.batches.manage', 'Create, edit, and transfer batches'),
  ('academics', 'enrollments.view', 'academics.enrollments.view', 'View student course enrollments'),
  ('academics', 'enrollments.manage', 'academics.enrollments.manage', 'Create, update, and cancel enrollments'),
  ('academics', 'attendance.view', 'academics.attendance.view', 'View class sessions and student attendance'),
  ('academics', 'attendance.manage', 'academics.attendance.manage', 'Mark and correct student attendance'),
  ('academics', 'timetable.view', 'academics.timetable.view', 'View weekly batch and trainer timetable'),
  ('academics', 'timetable.manage', 'academics.timetable.manage', 'Create and reschedule timetable slots'),
  ('academics', 'assessments.view', 'academics.assessments.view', 'View batch assessments and marks'),
  ('academics', 'assessments.manage', 'academics.assessments.manage', 'Create assessments and record student marks'),
  ('academics', 'progress.view', 'academics.progress.view', 'View student progress and completion metrics'),
  ('academics', 'certificates.manage', 'academics.certificates.manage', 'Verify eligibility and issue course certificates')
ON CONFLICT (code) DO NOTHING;

-- super_admin & admin
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code LIKE 'academics.%'
WHERE r.slug IN ('super_admin', 'admin')
ON CONFLICT DO NOTHING;

-- team_manager (full academics workflow within their assigned branch)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'academics.courses.view', 'academics.students.view', 'academics.students.manage',
  'academics.batches.view', 'academics.batches.manage',
  'academics.enrollments.view', 'academics.enrollments.manage',
  'academics.attendance.view', 'academics.attendance.manage',
  'academics.timetable.view', 'academics.timetable.manage',
  'academics.assessments.view', 'academics.assessments.manage',
  'academics.progress.view', 'academics.certificates.manage'
)
WHERE r.slug = 'team_manager'
ON CONFLICT DO NOTHING;

-- trainer
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'academics.courses.view', 'academics.students.view', 'academics.batches.view',
  'academics.enrollments.view', 'academics.attendance.view', 'academics.attendance.manage',
  'academics.timetable.view', 'academics.assessments.view', 'academics.assessments.manage',
  'academics.progress.view'
)
WHERE r.slug = 'trainer'
ON CONFLICT DO NOTHING;

-- counselor
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'academics.courses.view', 'academics.students.view', 'academics.students.manage',
  'academics.batches.view', 'academics.enrollments.view', 'academics.enrollments.manage',
  'academics.timetable.view', 'academics.progress.view'
)
WHERE r.slug = 'counselor'
ON CONFLICT DO NOTHING;

-- accountant & placement_officer
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'academics.courses.view', 'academics.students.view', 'academics.batches.view',
  'academics.enrollments.view', 'academics.progress.view'
)
WHERE r.slug IN ('accountant', 'placement_officer')
ON CONFLICT DO NOTHING;

-- viewer
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'academics.courses.view', 'academics.batches.view', 'academics.timetable.view'
)
WHERE r.slug = 'viewer'
ON CONFLICT DO NOTHING;

-- 11. Enable RLS & Enforce Strict Branch Isolation Across Direct + Indirect Academic Tables & Storage
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batch_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_reschedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_module_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_certificates ENABLE ROW LEVEL SECURITY;

-- branches
CREATE POLICY "branches_select_active"
  ON public.branches FOR SELECT TO authenticated
  USING (private.is_active_user() AND (private.has_all_branch_access() OR private.can_access_branch(id)));

CREATE POLICY "branches_manage_admin"
  ON public.branches FOR INSERT TO authenticated
  WITH CHECK (private.has_all_branch_access() AND (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage')));

CREATE POLICY "branches_update_admin"
  ON public.branches FOR UPDATE TO authenticated
  USING (private.has_all_branch_access() AND (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage')))
  WITH CHECK (private.has_all_branch_access() AND (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage')));

-- courses & course_modules (academy catalog)
DROP POLICY IF EXISTS "courses_select" ON public.courses;
DROP POLICY IF EXISTS "courses_insert" ON public.courses;
DROP POLICY IF EXISTS "courses_update" ON public.courses;
DROP POLICY IF EXISTS "courses_delete" ON public.courses;

CREATE POLICY "courses_select"
  ON public.courses FOR SELECT TO authenticated
  USING (private.has_permission('academics.courses.view') OR private.has_permission('academics:read'));

CREATE POLICY "courses_insert"
  ON public.courses FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage'));

CREATE POLICY "courses_update"
  ON public.courses FOR UPDATE TO authenticated
  USING (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage'))
  WITH CHECK (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage'));

CREATE POLICY "courses_delete"
  ON public.courses FOR DELETE TO authenticated
  USING (private.has_permission('academics:delete'));

CREATE POLICY "course_modules_select"
  ON public.course_modules FOR SELECT TO authenticated
  USING (private.has_permission('academics.courses.view') OR private.has_permission('academics:read'));

CREATE POLICY "course_modules_insert"
  ON public.course_modules FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage'));

CREATE POLICY "course_modules_update"
  ON public.course_modules FOR UPDATE TO authenticated
  USING (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage'))
  WITH CHECK (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage'));

CREATE POLICY "course_modules_delete"
  ON public.course_modules FOR DELETE TO authenticated
  USING (private.has_permission('academics.courses.manage') OR private.has_permission('academics:courses_manage'));

-- students (strict branch isolation)
DROP POLICY IF EXISTS "students_select" ON public.students;
DROP POLICY IF EXISTS "students_insert" ON public.students;
DROP POLICY IF EXISTS "students_update" ON public.students;
DROP POLICY IF EXISTS "students_delete" ON public.students;

CREATE POLICY "students_select"
  ON public.students FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.students.view') OR private.has_permission('students:read'))
    AND private.can_access_branch(branch_id)
  );

CREATE POLICY "students_insert"
  ON public.students FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('academics.students.manage') OR private.has_permission('students:create'))
    AND private.can_access_branch(branch_id)
  );

CREATE POLICY "students_update"
  ON public.students FOR UPDATE TO authenticated
  USING (
    (private.has_permission('academics.students.manage') OR private.has_permission('students:update'))
    AND private.can_access_branch(branch_id)
  )
  WITH CHECK (
    (private.has_permission('academics.students.manage') OR private.has_permission('students:update'))
    AND private.can_access_branch(branch_id)
  );

CREATE POLICY "students_delete"
  ON public.students FOR DELETE TO authenticated
  USING (private.has_permission('students:delete') AND private.can_access_branch(branch_id));

-- student_documents & student_activities (explicit branch + permission check through students)
CREATE POLICY "student_documents_select"
  ON public.student_documents FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.students.view') OR private.has_permission('students:read'))
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = student_documents.student_id
        AND private.can_access_branch(s.branch_id)
    )
  );

CREATE POLICY "student_documents_insert"
  ON public.student_documents FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('academics.students.manage') OR private.has_permission('students:create'))
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = student_documents.student_id
        AND private.can_access_branch(s.branch_id)
    )
  );

CREATE POLICY "student_documents_delete"
  ON public.student_documents FOR DELETE TO authenticated
  USING (
    (private.has_permission('academics.students.manage') OR private.has_permission('students:delete'))
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = student_documents.student_id
        AND private.can_access_branch(s.branch_id)
    )
  );

CREATE POLICY "student_activities_select"
  ON public.student_activities FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.students.view') OR private.has_permission('students:read'))
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = student_activities.student_id
        AND private.can_access_branch(s.branch_id)
    )
  );

CREATE POLICY "student_activities_insert"
  ON public.student_activities FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('academics.students.manage') OR private.has_permission('academics.enrollments.manage') OR private.has_permission('academics.batches.manage') OR private.has_permission('students:create'))
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = student_activities.student_id
        AND private.can_access_branch(s.branch_id)
    )
  );

-- Private Storage RLS for student-documents (<student_id>/<filename> enforces branch & student ownership)
DROP POLICY IF EXISTS "student_docs_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "student_docs_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "student_docs_storage_delete" ON storage.objects;

CREATE POLICY "student_docs_storage_select"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'student-documents'
    AND (private.has_permission('academics.students.view') OR private.has_permission('students:read'))
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = ((storage.foldername(name))[1])::uuid
        AND private.can_access_branch(s.branch_id)
    )
  );

CREATE POLICY "student_docs_storage_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'student-documents'
    AND (private.has_permission('academics.students.manage') OR private.has_permission('students:create'))
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = ((storage.foldername(name))[1])::uuid
        AND private.can_access_branch(s.branch_id)
    )
  );

CREATE POLICY "student_docs_storage_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'student-documents'
    AND (private.has_permission('academics.students.manage') OR private.has_permission('students:delete'))
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = ((storage.foldername(name))[1])::uuid
        AND private.can_access_branch(s.branch_id)
    )
  );

-- batches (strict branch isolation + trainer scope)
DROP POLICY IF EXISTS "batches_select" ON public.batches;
DROP POLICY IF EXISTS "batches_insert" ON public.batches;
DROP POLICY IF EXISTS "batches_update" ON public.batches;
DROP POLICY IF EXISTS "batches_delete" ON public.batches;

CREATE POLICY "batches_select"
  ON public.batches FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.batches.view') OR private.has_permission('academics:read') OR trainer_id = (SELECT auth.uid()))
    AND private.can_access_branch(branch_id)
  );

CREATE POLICY "batches_insert"
  ON public.batches FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('academics.batches.manage') OR private.has_permission('academics:batches_manage'))
    AND private.can_access_branch(branch_id)
  );

CREATE POLICY "batches_update"
  ON public.batches FOR UPDATE TO authenticated
  USING (
    (private.has_permission('academics.batches.manage') OR private.has_permission('academics:batches_manage') OR (private.has_permission('academics:update_own_batch') AND trainer_id = (SELECT auth.uid())))
    AND private.can_access_branch(branch_id)
  )
  WITH CHECK (
    (private.has_permission('academics.batches.manage') OR private.has_permission('academics:batches_manage') OR (private.has_permission('academics:update_own_batch') AND trainer_id = (SELECT auth.uid())))
    AND private.can_access_branch(branch_id)
  );

CREATE POLICY "batches_delete"
  ON public.batches FOR DELETE TO authenticated
  USING (private.has_permission('academics:delete') AND private.can_access_branch(branch_id));

-- enrollments, enrollment_history, batch_transfers (enforce branch on both batch and student)
DROP POLICY IF EXISTS "enrollments_select" ON public.enrollments;
DROP POLICY IF EXISTS "enrollments_insert" ON public.enrollments;
DROP POLICY IF EXISTS "enrollments_update" ON public.enrollments;
DROP POLICY IF EXISTS "enrollments_delete" ON public.enrollments;

CREATE POLICY "enrollments_select"
  ON public.enrollments FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.enrollments.view') OR private.has_permission('students:read') OR private.has_permission('academics:read'))
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = enrollments.batch_id AND private.can_access_branch(b.branch_id))
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = enrollments.student_id AND private.can_access_branch(s.branch_id))
  );

CREATE POLICY "enrollments_insert"
  ON public.enrollments FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('academics.enrollments.manage') OR private.has_permission('students:create'))
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = enrollments.batch_id AND private.can_access_branch(b.branch_id))
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = enrollments.student_id AND private.can_access_branch(s.branch_id))
  );

CREATE POLICY "enrollments_update"
  ON public.enrollments FOR UPDATE TO authenticated
  USING (
    (private.has_permission('academics.enrollments.manage') OR private.has_permission('academics.batches.manage') OR private.has_permission('students:update'))
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = enrollments.batch_id AND private.can_access_branch(b.branch_id))
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = enrollments.student_id AND private.can_access_branch(s.branch_id))
  )
  WITH CHECK (
    (private.has_permission('academics.enrollments.manage') OR private.has_permission('academics.batches.manage') OR private.has_permission('students:update'))
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = enrollments.batch_id AND private.can_access_branch(b.branch_id))
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = enrollments.student_id AND private.can_access_branch(s.branch_id))
  );

CREATE POLICY "enrollments_delete"
  ON public.enrollments FOR DELETE TO authenticated
  USING (
    private.has_permission('students:delete')
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = enrollments.batch_id AND private.can_access_branch(b.branch_id))
  );

CREATE POLICY "enrollment_history_select"
  ON public.enrollment_history FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.enrollments.view') OR private.has_permission('academics.batches.view') OR private.has_permission('students:read'))
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = enrollment_history.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "enrollment_history_insert"
  ON public.enrollment_history FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('academics.enrollments.manage') OR private.has_permission('academics.batches.manage'))
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = enrollment_history.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "batch_transfers_select"
  ON public.batch_transfers FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.batches.view') OR private.has_permission('academics.enrollments.view') OR private.has_permission('academics:read'))
    AND EXISTS (
      SELECT 1 FROM public.batches fb
      JOIN public.batches tb ON tb.id = batch_transfers.to_batch_id
      WHERE fb.id = batch_transfers.from_batch_id
        AND private.can_access_branch(fb.branch_id)
        AND private.can_access_branch(tb.branch_id)
    )
  );

CREATE POLICY "batch_transfers_insert"
  ON public.batch_transfers FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('academics.batches.manage') OR private.has_permission('academics.enrollments.manage'))
    AND EXISTS (
      SELECT 1 FROM public.batches fb
      JOIN public.batches tb ON tb.id = batch_transfers.to_batch_id
      WHERE fb.id = batch_transfers.from_batch_id
        AND private.can_access_branch(fb.branch_id)
        AND private.can_access_branch(tb.branch_id)
    )
  );

-- timetable_slots & timetable_reschedules
CREATE POLICY "timetable_slots_select"
  ON public.timetable_slots FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.timetable.view') OR private.has_permission('academics:read') OR trainer_id = (SELECT auth.uid()))
    AND private.can_access_branch(branch_id)
  );

CREATE POLICY "timetable_slots_insert"
  ON public.timetable_slots FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('academics.timetable.manage') AND private.can_access_branch(branch_id));

CREATE POLICY "timetable_slots_update"
  ON public.timetable_slots FOR UPDATE TO authenticated
  USING (private.has_permission('academics.timetable.manage') AND private.can_access_branch(branch_id))
  WITH CHECK (private.has_permission('academics.timetable.manage') AND private.can_access_branch(branch_id));

CREATE POLICY "timetable_slots_delete"
  ON public.timetable_slots FOR DELETE TO authenticated
  USING (private.has_permission('academics.timetable.manage') AND private.can_access_branch(branch_id));

CREATE POLICY "timetable_reschedules_select"
  ON public.timetable_reschedules FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.timetable.view') OR private.has_permission('academics:read'))
    AND EXISTS (
      SELECT 1 FROM public.timetable_slots ts
      WHERE ts.id = timetable_reschedules.timetable_slot_id
        AND private.can_access_branch(ts.branch_id)
    )
  );

CREATE POLICY "timetable_reschedules_insert"
  ON public.timetable_reschedules FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('academics.timetable.manage')
    AND EXISTS (
      SELECT 1 FROM public.timetable_slots ts
      WHERE ts.id = timetable_reschedules.timetable_slot_id
        AND private.can_access_branch(ts.branch_id)
    )
  );

-- class_sessions, student_attendance, attendance_corrections (strict branch + trainer ownership checks)
CREATE POLICY "class_sessions_select"
  ON public.class_sessions FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.attendance.view') OR private.has_permission('attendance:read') OR trainer_id = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = class_sessions.batch_id AND private.can_access_branch(b.branch_id))
  );

CREATE POLICY "class_sessions_insert"
  ON public.class_sessions FOR INSERT TO authenticated
  WITH CHECK (
    (
      private.has_permission('attendance:manage')
      OR (
        (private.has_permission('academics.attendance.manage') OR private.has_permission('attendance:mark_own'))
        AND EXISTS (
          SELECT 1 FROM public.batches b
          WHERE b.id = class_sessions.batch_id
            AND (b.trainer_id = (SELECT auth.uid()) OR private.has_permission('academics.batches.manage') OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager'))
        )
      )
    )
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = class_sessions.batch_id AND private.can_access_branch(b.branch_id))
  );

CREATE POLICY "class_sessions_update"
  ON public.class_sessions FOR UPDATE TO authenticated
  USING (
    (
      private.has_permission('attendance:manage')
      OR (
        (private.has_permission('academics.attendance.manage') OR private.has_permission('attendance:mark_own'))
        AND EXISTS (
          SELECT 1 FROM public.batches b
          WHERE b.id = class_sessions.batch_id
            AND (b.trainer_id = (SELECT auth.uid()) OR private.has_permission('academics.batches.manage') OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager'))
        )
      )
    )
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = class_sessions.batch_id AND private.can_access_branch(b.branch_id))
  )
  WITH CHECK (
    (
      private.has_permission('attendance:manage')
      OR (
        (private.has_permission('academics.attendance.manage') OR private.has_permission('attendance:mark_own'))
        AND EXISTS (
          SELECT 1 FROM public.batches b
          WHERE b.id = class_sessions.batch_id
            AND (b.trainer_id = (SELECT auth.uid()) OR private.has_permission('academics.batches.manage') OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager'))
        )
      )
    )
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = class_sessions.batch_id AND private.can_access_branch(b.branch_id))
  );

DROP POLICY IF EXISTS "student_attendance_select" ON public.student_attendance;
DROP POLICY IF EXISTS "student_attendance_insert" ON public.student_attendance;
DROP POLICY IF EXISTS "student_attendance_update" ON public.student_attendance;
DROP POLICY IF EXISTS "student_attendance_delete" ON public.student_attendance;

CREATE POLICY "student_attendance_select"
  ON public.student_attendance FOR SELECT TO authenticated
  USING (
    (
      private.has_permission('academics.attendance.view')
      OR private.has_permission('attendance:read')
      OR EXISTS (SELECT 1 FROM public.batches b WHERE b.id = student_attendance.batch_id AND b.trainer_id = (SELECT auth.uid()))
    )
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = student_attendance.batch_id AND private.can_access_branch(b.branch_id))
  );

CREATE POLICY "student_attendance_insert"
  ON public.student_attendance FOR INSERT TO authenticated
  WITH CHECK (
    (
      private.has_permission('attendance:manage')
      OR (
        (private.has_permission('academics.attendance.manage') OR private.has_permission('attendance:mark_own'))
        AND EXISTS (
          SELECT 1 FROM public.batches b
          WHERE b.id = student_attendance.batch_id
            AND (b.trainer_id = (SELECT auth.uid()) OR private.has_permission('academics.batches.manage') OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager'))
        )
      )
    )
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = student_attendance.batch_id AND private.can_access_branch(b.branch_id))
  );

CREATE POLICY "student_attendance_update"
  ON public.student_attendance FOR UPDATE TO authenticated
  USING (
    (
      private.has_permission('attendance:manage')
      OR (
        (private.has_permission('academics.attendance.manage') OR private.has_permission('attendance:mark_own'))
        AND EXISTS (
          SELECT 1 FROM public.batches b
          WHERE b.id = student_attendance.batch_id
            AND (b.trainer_id = (SELECT auth.uid()) OR private.has_permission('academics.batches.manage') OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager'))
        )
      )
    )
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = student_attendance.batch_id AND private.can_access_branch(b.branch_id))
  )
  WITH CHECK (
    (
      private.has_permission('attendance:manage')
      OR (
        (private.has_permission('academics.attendance.manage') OR private.has_permission('attendance:mark_own'))
        AND EXISTS (
          SELECT 1 FROM public.batches b
          WHERE b.id = student_attendance.batch_id
            AND (b.trainer_id = (SELECT auth.uid()) OR private.has_permission('academics.batches.manage') OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager'))
        )
      )
    )
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = student_attendance.batch_id AND private.can_access_branch(b.branch_id))
  );

CREATE POLICY "student_attendance_delete"
  ON public.student_attendance FOR DELETE TO authenticated
  USING (
    (
      private.has_permission('attendance:manage')
      OR (private.has_permission('academics.attendance.manage') AND private.current_role_slug() IN ('super_admin', 'admin', 'team_manager'))
    )
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = student_attendance.batch_id AND private.can_access_branch(b.branch_id))
  );

CREATE POLICY "attendance_corrections_select"
  ON public.attendance_corrections FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.attendance.view') OR private.has_permission('attendance:read'))
    AND EXISTS (
      SELECT 1 FROM public.student_attendance sa
      JOIN public.batches b ON b.id = sa.batch_id
      WHERE sa.id = attendance_corrections.attendance_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "attendance_corrections_insert"
  ON public.attendance_corrections FOR INSERT TO authenticated
  WITH CHECK (
    (
      private.has_permission('attendance:manage')
      OR (
        private.has_permission('academics.attendance.manage')
        AND EXISTS (
          SELECT 1 FROM public.student_attendance sa
          JOIN public.batches b ON b.id = sa.batch_id
          WHERE sa.id = attendance_corrections.attendance_id
            AND (b.trainer_id = (SELECT auth.uid()) OR private.has_permission('academics.batches.manage') OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager'))
        )
      )
    )
    AND EXISTS (
      SELECT 1 FROM public.student_attendance sa
      JOIN public.batches b ON b.id = sa.batch_id
      WHERE sa.id = attendance_corrections.attendance_id
        AND private.can_access_branch(b.branch_id)
    )
  );

-- assessments, assessment_submissions, progress, certificates (strict branch checks)
CREATE POLICY "assessments_select"
  ON public.assessments FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.assessments.view') OR private.has_permission('academics:read'))
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = assessments.batch_id AND private.can_access_branch(b.branch_id))
  );

CREATE POLICY "assessments_insert"
  ON public.assessments FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('academics.assessments.manage')
    AND EXISTS (
      SELECT 1 FROM public.batches b
      WHERE b.id = assessments.batch_id
        AND private.can_access_branch(b.branch_id)
        AND (
          b.trainer_id = (SELECT auth.uid())
          OR private.has_permission('academics.batches.manage')
          OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager')
        )
    )
  );

CREATE POLICY "assessments_update"
  ON public.assessments FOR UPDATE TO authenticated
  USING (
    private.has_permission('academics.assessments.manage')
    AND EXISTS (
      SELECT 1 FROM public.batches b
      WHERE b.id = assessments.batch_id
        AND private.can_access_branch(b.branch_id)
        AND (
          b.trainer_id = (SELECT auth.uid())
          OR private.has_permission('academics.batches.manage')
          OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager')
        )
    )
  )
  WITH CHECK (
    private.has_permission('academics.assessments.manage')
    AND EXISTS (
      SELECT 1 FROM public.batches b
      WHERE b.id = assessments.batch_id
        AND private.can_access_branch(b.branch_id)
        AND (
          b.trainer_id = (SELECT auth.uid())
          OR private.has_permission('academics.batches.manage')
          OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager')
        )
    )
  );

CREATE POLICY "assessment_submissions_select"
  ON public.assessment_submissions FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.assessments.view') OR private.has_permission('academics.progress.view'))
    AND EXISTS (
      SELECT 1 FROM public.assessments a
      JOIN public.batches b ON b.id = a.batch_id
      WHERE a.id = assessment_submissions.assessment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "assessment_submissions_insert"
  ON public.assessment_submissions FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('academics.assessments.manage')
    AND EXISTS (
      SELECT 1 FROM public.assessments a
      JOIN public.batches b ON b.id = a.batch_id
      WHERE a.id = assessment_submissions.assessment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "assessment_submissions_update"
  ON public.assessment_submissions FOR UPDATE TO authenticated
  USING (
    private.has_permission('academics.assessments.manage')
    AND EXISTS (
      SELECT 1 FROM public.assessments a
      JOIN public.batches b ON b.id = a.batch_id
      WHERE a.id = assessment_submissions.assessment_id
        AND private.can_access_branch(b.branch_id)
    )
  )
  WITH CHECK (
    private.has_permission('academics.assessments.manage')
    AND EXISTS (
      SELECT 1 FROM public.assessments a
      JOIN public.batches b ON b.id = a.batch_id
      WHERE a.id = assessment_submissions.assessment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "student_module_progress_select"
  ON public.student_module_progress FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.progress.view') OR private.has_permission('academics:read'))
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_module_progress.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "student_module_progress_upsert"
  ON public.student_module_progress FOR INSERT TO authenticated
  WITH CHECK (
    (private.has_permission('academics.assessments.manage') OR private.has_permission('academics.batches.manage'))
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_module_progress.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "student_module_progress_update"
  ON public.student_module_progress FOR UPDATE TO authenticated
  USING (
    (private.has_permission('academics.assessments.manage') OR private.has_permission('academics.batches.manage'))
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_module_progress.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  )
  WITH CHECK (
    (private.has_permission('academics.assessments.manage') OR private.has_permission('academics.batches.manage'))
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_module_progress.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "student_certificates_select"
  ON public.student_certificates FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.progress.view') OR private.has_permission('academics.certificates.manage'))
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_certificates.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "student_certificates_insert"
  ON public.student_certificates FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('academics.certificates.manage')
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_certificates.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

CREATE POLICY "student_certificates_update"
  ON public.student_certificates FOR UPDATE TO authenticated
  USING (
    private.has_permission('academics.certificates.manage')
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_certificates.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  )
  WITH CHECK (
    private.has_permission('academics.certificates.manage')
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_certificates.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );

-- 12. Atomic Concurrency-Safe Transactional RPCs (SECURITY INVOKER)

-- 12a. Atomic Student Enrollment (locks batch & student, snapshots fee, prevents overcapacity/duplicates)
CREATE OR REPLACE FUNCTION public.create_enrollment_tx(
  p_student_id UUID,
  p_batch_id UUID,
  p_total_fee_inr NUMERIC DEFAULT NULL,
  p_discount_inr NUMERIC DEFAULT 0,
  p_discount_reason TEXT DEFAULT NULL,
  p_invoice_reference TEXT DEFAULT NULL,
  p_payment_status TEXT DEFAULT 'pending',
  p_notes TEXT DEFAULT NULL,
  p_enrolled_on DATE DEFAULT NULL
)
RETURNS public.enrollments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_batch RECORD;
  v_student RECORD;
  v_course_fee NUMERIC(12, 2);
  v_active_count INTEGER;
  v_enr public.enrollments;
BEGIN
  IF NOT (private.has_permission('academics.enrollments.manage') OR private.has_permission('students:create')) THEN
    RAISE EXCEPTION 'Missing permission to create enrollment';
  END IF;

  -- Canonical lock order: batch -> student
  SELECT id, course_id, branch_id, capacity, status INTO v_batch
  FROM public.batches
  WHERE id = p_batch_id
  FOR UPDATE;

  IF NOT FOUND OR NOT private.can_access_branch(v_batch.branch_id) THEN
    RAISE EXCEPTION 'Target batch not found or branch access denied';
  END IF;

  IF v_batch.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot enroll into a cancelled batch';
  END IF;

  SELECT id, branch_id INTO v_student
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND OR NOT private.can_access_branch(v_student.branch_id) THEN
    RAISE EXCEPTION 'Student not found or branch access denied';
  END IF;

  IF v_student.branch_id IS DISTINCT FROM v_batch.branch_id AND NOT private.has_all_branch_access() THEN
    RAISE EXCEPTION 'Cannot enroll student across different branches';
  END IF;

  SELECT COUNT(*)::int INTO v_active_count
  FROM public.enrollments e
  WHERE e.batch_id = p_batch_id
    AND e.status IN ('active', 'paused');

  IF v_active_count >= v_batch.capacity THEN
    RAISE EXCEPTION 'Batch capacity (%) reached. No seats remaining.', v_batch.capacity;
  END IF;

  IF p_total_fee_inr IS NULL THEN
    SELECT base_fee_inr INTO v_course_fee FROM public.courses WHERE id = v_batch.course_id;
    p_total_fee_inr := COALESCE(v_course_fee, 0);
  END IF;

  INSERT INTO public.enrollments (
    student_id, batch_id, course_id, enrolled_on,
    total_fee_inr, discount_inr, discount_reason,
    invoice_reference, payment_status, status, notes, created_by
  ) VALUES (
    p_student_id, p_batch_id, v_batch.course_id,
    COALESCE(p_enrolled_on, (timezone('Asia/Kolkata', now()))::date),
    p_total_fee_inr, COALESCE(p_discount_inr, 0), p_discount_reason,
    p_invoice_reference, COALESCE(p_payment_status, 'pending'),
    'active', p_notes, (SELECT auth.uid())
  )
  RETURNING * INTO v_enr;

  INSERT INTO public.enrollment_history (
    enrollment_id, student_id, action, new_data, actor_id
  ) VALUES (
    v_enr.id, p_student_id, 'created',
    jsonb_build_object(
      'batch_id', v_enr.batch_id,
      'course_id', v_enr.course_id,
      'total_fee_inr', v_enr.total_fee_inr,
      'discount_inr', v_enr.discount_inr,
      'net_fee_inr', v_enr.net_fee_inr,
      'payment_status', v_enr.payment_status
    ),
    (SELECT auth.uid())
  );

  INSERT INTO public.student_activities (
    student_id, actor_id, activity_type, summary, metadata
  ) VALUES (
    p_student_id, (SELECT auth.uid()), 'enrolled',
    'Enrolled student into batch',
    jsonb_build_object('enrollment_id', v_enr.id, 'batch_id', v_enr.batch_id, 'course_id', v_enr.course_id, 'net_fee_inr', v_enr.net_fee_inr)
  );

  RETURN v_enr;
END;
$$;

-- 12b. Atomic Batch Transfer (deadlock-free ascending batch UUID locking)
CREATE OR REPLACE FUNCTION public.transfer_student_batch_tx(
  p_enrollment_id UUID,
  p_to_batch_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS public.enrollments
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_peek RECORD;
  v_enr public.enrollments;
  v_from_batch RECORD;
  v_to_batch RECORD;
  v_active_count INTEGER;
  v_b RECORD;
BEGIN
  IF NOT (private.has_permission('academics.batches.manage') OR private.has_permission('academics.enrollments.manage')) THEN
    RAISE EXCEPTION 'Missing permission to transfer student batches';
  END IF;

  SELECT id, batch_id, student_id, status INTO v_peek
  FROM public.enrollments
  WHERE id = p_enrollment_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enrollment not found or access denied';
  END IF;

  IF v_peek.batch_id = p_to_batch_id THEN
    SELECT * INTO v_enr FROM public.enrollments WHERE id = p_enrollment_id;
    RETURN v_enr;
  END IF;

  -- Deadlock-free canonical batch lock order (ascending UUID)
  FOR v_b IN
    SELECT id, course_id, branch_id, capacity, status
    FROM public.batches
    WHERE id IN (v_peek.batch_id, p_to_batch_id)
    ORDER BY id ASC
    FOR UPDATE
  LOOP
    IF v_b.id = v_peek.batch_id THEN
      v_from_batch := v_b;
    ELSIF v_b.id = p_to_batch_id THEN
      v_to_batch := v_b;
    END IF;
  END LOOP;

  IF v_from_batch.id IS NULL OR v_to_batch.id IS NULL THEN
    RAISE EXCEPTION 'Source or destination batch not found or branch access denied';
  END IF;

  IF NOT private.can_access_branch(v_from_batch.branch_id) OR NOT private.can_access_branch(v_to_batch.branch_id) THEN
    RAISE EXCEPTION 'Branch access denied for batch transfer';
  END IF;

  IF v_to_batch.branch_id IS DISTINCT FROM v_from_batch.branch_id AND NOT private.has_all_branch_access() THEN
    RAISE EXCEPTION 'Cross-branch transfer requires multi-branch admin privilege';
  END IF;

  IF v_to_batch.course_id <> v_from_batch.course_id THEN
    RAISE EXCEPTION 'Target batch must belong to the same course';
  END IF;

  IF v_to_batch.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot transfer into a cancelled batch';
  END IF;

  -- Lock the enrollment row after batches are locked
  SELECT * INTO v_enr
  FROM public.enrollments
  WHERE id = p_enrollment_id
  FOR UPDATE;

  IF v_enr.batch_id <> v_peek.batch_id THEN
    RAISE EXCEPTION 'Enrollment batch changed concurrently; please retry transfer';
  END IF;

  IF v_enr.status NOT IN ('active', 'paused') THEN
    RAISE EXCEPTION 'Only active or paused enrollments can be transferred';
  END IF;

  SELECT COUNT(*)::int INTO v_active_count
  FROM public.enrollments e
  WHERE e.batch_id = p_to_batch_id
    AND e.status IN ('active', 'paused');

  IF v_active_count >= v_to_batch.capacity THEN
    RAISE EXCEPTION 'Target batch capacity (%) reached. No seats remaining.', v_to_batch.capacity;
  END IF;

  UPDATE public.enrollments
  SET batch_id = p_to_batch_id
  WHERE id = p_enrollment_id
  RETURNING * INTO v_enr;

  INSERT INTO public.batch_transfers (enrollment_id, student_id, from_batch_id, to_batch_id, reason, transferred_by)
  VALUES (p_enrollment_id, v_enr.student_id, v_from_batch.id, p_to_batch_id, p_reason, (SELECT auth.uid()));

  INSERT INTO public.enrollment_history (enrollment_id, student_id, action, old_data, new_data, reason, actor_id)
  VALUES (
    p_enrollment_id,
    v_enr.student_id,
    'batch_transferred',
    jsonb_build_object('batch_id', v_from_batch.id),
    jsonb_build_object('batch_id', p_to_batch_id),
    p_reason,
    (SELECT auth.uid())
  );

  INSERT INTO public.student_activities (student_id, actor_id, activity_type, summary, metadata)
  VALUES (
    v_enr.student_id,
    (SELECT auth.uid()),
    'batch_transfer',
    'Transferred student to a new batch',
    jsonb_build_object('enrollment_id', p_enrollment_id, 'from_batch_id', v_from_batch.id, 'to_batch_id', p_to_batch_id, 'reason', p_reason)
  );

  RETURN v_enr;
END;
$$;

-- 12c. Atomic Bulk Session Attendance Upsert (locks class_session)
CREATE OR REPLACE FUNCTION public.upsert_session_attendance_tx(
  p_session_id UUID,
  p_entries JSONB
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_session RECORD;
  v_batch RECORD;
  v_item JSONB;
  v_count INTEGER := 0;
BEGIN
  SELECT * INTO v_session
  FROM public.class_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Class session not found or access denied';
  END IF;

  SELECT id, branch_id, trainer_id INTO v_batch
  FROM public.batches
  WHERE id = v_session.batch_id;

  IF NOT private.can_access_branch(v_batch.branch_id) THEN
    RAISE EXCEPTION 'Branch access denied for attendance marking';
  END IF;

  IF NOT (
    private.has_permission('attendance:manage')
    OR (
      (private.has_permission('academics.attendance.manage') OR private.has_permission('attendance:mark_own'))
      AND (
        v_batch.trainer_id = (SELECT auth.uid())
        OR private.has_permission('academics.batches.manage')
        OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager')
      )
    )
  ) THEN
    RAISE EXCEPTION 'Missing permission to mark attendance for this session';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_entries, '[]'::jsonb))
  LOOP
    INSERT INTO public.student_attendance (
      session_id, batch_id, enrollment_id, session_date, status, remarks, marked_by
    ) VALUES (
      p_session_id,
      v_session.batch_id,
      (v_item->>'enrollment_id')::uuid,
      v_session.session_date,
      v_item->>'status',
      NULLIF(trim(COALESCE(v_item->>'remarks', '')), ''),
      (SELECT auth.uid())
    )
    ON CONFLICT (session_id, enrollment_id) WHERE session_id IS NOT NULL
    DO UPDATE SET
      status = EXCLUDED.status,
      remarks = EXCLUDED.remarks,
      marked_by = (SELECT auth.uid());

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 12d. Atomic Attendance Correction with Row Lock & Immutable Audit Trail
CREATE OR REPLACE FUNCTION public.correct_attendance_tx(
  p_attendance_id UUID,
  p_new_status TEXT,
  p_new_remarks TEXT DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS public.student_attendance
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_att public.student_attendance;
  v_batch RECORD;
BEGIN
  IF p_new_status NOT IN ('present', 'absent', 'late', 'leave', 'excused') THEN
    RAISE EXCEPTION 'Invalid attendance status: %', p_new_status;
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RAISE EXCEPTION 'Correction reason (minimum 3 characters) is required';
  END IF;

  SELECT * INTO v_att
  FROM public.student_attendance
  WHERE id = p_attendance_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attendance record not found or access denied';
  END IF;

  SELECT id, branch_id, trainer_id INTO v_batch
  FROM public.batches
  WHERE id = v_att.batch_id;

  IF NOT private.can_access_branch(v_batch.branch_id) THEN
    RAISE EXCEPTION 'Branch access denied for attendance correction';
  END IF;

  IF NOT (
    private.has_permission('attendance:manage')
    OR (
      private.has_permission('academics.attendance.manage')
      AND (
        v_batch.trainer_id = (SELECT auth.uid())
        OR private.has_permission('academics.batches.manage')
        OR private.current_role_slug() IN ('super_admin', 'admin', 'team_manager')
      )
    )
  ) THEN
    RAISE EXCEPTION 'Missing permission to correct attendance';
  END IF;

  IF v_att.status = p_new_status AND COALESCE(v_att.remarks, '') = COALESCE(p_new_remarks, COALESCE(v_att.remarks, '')) THEN
    RETURN v_att;
  END IF;

  INSERT INTO public.attendance_corrections (
    attendance_id, old_status, new_status, old_remarks, new_remarks, reason, corrected_by
  ) VALUES (
    p_attendance_id, v_att.status, p_new_status, v_att.remarks, p_new_remarks, trim(p_reason), (SELECT auth.uid())
  );

  UPDATE public.student_attendance
  SET
    status = p_new_status,
    remarks = COALESCE(p_new_remarks, remarks),
    marked_by = (SELECT auth.uid())
  WHERE id = p_attendance_id
  RETURNING * INTO v_att;

  RETURN v_att;
END;
$$;
