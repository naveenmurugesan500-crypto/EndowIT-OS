-- Migration 0003: Academics — Courses, Batches, Students, Enrollments, Attendance

-- 1. Courses
CREATE TABLE public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('it_development', 'digital_marketing', 'data_ai', 'cloud_devops', 'design', 'other')),
  duration_weeks INTEGER NOT NULL CHECK (duration_weeks > 0),
  base_fee_inr NUMERIC(12, 2) NOT NULL CHECK (base_fee_inr >= 0),
  description TEXT,
  syllabus_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_courses_is_active ON public.courses(is_active);
CREATE INDEX idx_courses_category ON public.courses(category);

CREATE TRIGGER trg_courses_updated_at
  BEFORE UPDATE ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Batches
CREATE TABLE public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  trainer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  schedule_summary TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'offline' CHECK (mode IN ('offline', 'online', 'hybrid')),
  capacity INTEGER NOT NULL DEFAULT 25 CHECK (capacity > 0),
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'ongoing', 'completed', 'cancelled')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX idx_batches_course_id ON public.batches(course_id);
CREATE INDEX idx_batches_trainer_id ON public.batches(trainer_id);
CREATE INDEX idx_batches_status ON public.batches(status);

CREATE TRIGGER trg_batches_updated_at
  BEFORE UPDATE ON public.batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Students
CREATE TABLE public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL,
  alternate_phone TEXT,
  date_of_birth DATE,
  gender TEXT CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
  guardian_name TEXT,
  guardian_phone TEXT,
  address TEXT,
  city TEXT,
  highest_qualification TEXT,
  lead_id UUID REFERENCES public.leads(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'dropped', 'on_hold')),
  joined_at DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX idx_students_status ON public.students(status);
CREATE INDEX idx_students_phone ON public.students(phone);
CREATE INDEX idx_students_lead_id ON public.students(lead_id);

CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Link leads FKs back to courses & students now that both tables exist
ALTER TABLE public.leads
  ADD CONSTRAINT fk_leads_interested_course
    FOREIGN KEY (interested_course_id) REFERENCES public.courses(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_leads_converted_student
    FOREIGN KEY (converted_student_id) REFERENCES public.students(id) ON DELETE SET NULL;

CREATE INDEX idx_leads_interested_course_id ON public.leads(interested_course_id);

-- 4. Enrollments
CREATE TABLE public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE RESTRICT,
  enrolled_on DATE NOT NULL DEFAULT (timezone('Asia/Kolkata', now()))::date,
  total_fee_inr NUMERIC(12, 2) NOT NULL CHECK (total_fee_inr >= 0),
  discount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_inr >= 0),
  net_fee_inr NUMERIC(12, 2) GENERATED ALWAYS AS (GREATEST(total_fee_inr - discount_inr, 0)) STORED,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'dropped', 'paused')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (student_id, batch_id)
);

CREATE INDEX idx_enrollments_student_id ON public.enrollments(student_id);
CREATE INDEX idx_enrollments_batch_id ON public.enrollments(batch_id);
CREATE INDEX idx_enrollments_status ON public.enrollments(status);

CREATE TRIGGER trg_enrollments_updated_at
  BEFORE UPDATE ON public.enrollments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Student Attendance
CREATE TABLE public.student_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  enrollment_id UUID NOT NULL REFERENCES public.enrollments(id) ON DELETE CASCADE,
  session_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  remarks TEXT,
  marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (enrollment_id, session_date)
);

CREATE INDEX idx_student_attendance_batch_date ON public.student_attendance(batch_id, session_date DESC);

CREATE TRIGGER trg_student_attendance_updated_at
  BEFORE UPDATE ON public.student_attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enable RLS
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendance ENABLE ROW LEVEL SECURITY;

-- RLS: courses
CREATE POLICY "courses_select"
  ON public.courses FOR SELECT TO authenticated
  USING (private.has_permission('academics:read'));

CREATE POLICY "courses_insert"
  ON public.courses FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('academics:courses_manage'));

CREATE POLICY "courses_update"
  ON public.courses FOR UPDATE TO authenticated
  USING (private.has_permission('academics:courses_manage'))
  WITH CHECK (private.has_permission('academics:courses_manage'));

CREATE POLICY "courses_delete"
  ON public.courses FOR DELETE TO authenticated
  USING (private.has_permission('academics:delete'));

-- RLS: batches
CREATE POLICY "batches_select"
  ON public.batches FOR SELECT TO authenticated
  USING (
    private.has_permission('academics:read')
    OR trainer_id = (SELECT auth.uid())
  );

CREATE POLICY "batches_insert"
  ON public.batches FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('academics:batches_manage'));

CREATE POLICY "batches_update"
  ON public.batches FOR UPDATE TO authenticated
  USING (
    private.has_permission('academics:batches_manage')
    OR (private.has_permission('academics:update_own_batch') AND trainer_id = (SELECT auth.uid()))
  )
  WITH CHECK (
    private.has_permission('academics:batches_manage')
    OR (private.has_permission('academics:update_own_batch') AND trainer_id = (SELECT auth.uid()))
  );

CREATE POLICY "batches_delete"
  ON public.batches FOR DELETE TO authenticated
  USING (private.has_permission('academics:delete'));

-- RLS: students
CREATE POLICY "students_select"
  ON public.students FOR SELECT TO authenticated
  USING (private.has_permission('students:read'));

CREATE POLICY "students_insert"
  ON public.students FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('students:create'));

CREATE POLICY "students_update"
  ON public.students FOR UPDATE TO authenticated
  USING (private.has_permission('students:update'))
  WITH CHECK (private.has_permission('students:update'));

CREATE POLICY "students_delete"
  ON public.students FOR DELETE TO authenticated
  USING (private.has_permission('students:delete'));

-- RLS: enrollments
CREATE POLICY "enrollments_select"
  ON public.enrollments FOR SELECT TO authenticated
  USING (private.has_permission('students:read') OR private.has_permission('academics:read'));

CREATE POLICY "enrollments_insert"
  ON public.enrollments FOR INSERT TO authenticated
  WITH CHECK (private.has_permission('students:create'));

CREATE POLICY "enrollments_update"
  ON public.enrollments FOR UPDATE TO authenticated
  USING (private.has_permission('students:update'))
  WITH CHECK (private.has_permission('students:update'));

CREATE POLICY "enrollments_delete"
  ON public.enrollments FOR DELETE TO authenticated
  USING (private.has_permission('students:delete'));

-- RLS: student_attendance
CREATE POLICY "student_attendance_select"
  ON public.student_attendance FOR SELECT TO authenticated
  USING (
    private.has_permission('attendance:read')
    OR EXISTS (
      SELECT 1 FROM public.batches b
      WHERE b.id = student_attendance.batch_id AND b.trainer_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "student_attendance_insert"
  ON public.student_attendance FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('attendance:manage')
    OR (
      private.has_permission('attendance:mark_own')
      AND EXISTS (
        SELECT 1 FROM public.batches b
        WHERE b.id = student_attendance.batch_id AND b.trainer_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "student_attendance_update"
  ON public.student_attendance FOR UPDATE TO authenticated
  USING (
    private.has_permission('attendance:manage')
    OR (
      private.has_permission('attendance:mark_own')
      AND EXISTS (
        SELECT 1 FROM public.batches b
        WHERE b.id = student_attendance.batch_id AND b.trainer_id = (SELECT auth.uid())
      )
    )
  )
  WITH CHECK (
    private.has_permission('attendance:manage')
    OR (
      private.has_permission('attendance:mark_own')
      AND EXISTS (
        SELECT 1 FROM public.batches b
        WHERE b.id = student_attendance.batch_id AND b.trainer_id = (SELECT auth.uid())
      )
    )
  );

CREATE POLICY "student_attendance_delete"
  ON public.student_attendance FOR DELETE TO authenticated
  USING (private.has_permission('attendance:manage'));
