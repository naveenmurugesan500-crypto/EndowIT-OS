-- Migration 0011: Tighten Academics RLS SELECT policies so legacy broad 'academics:read'
-- cannot bypass least-privilege module permissions for Enrollments, Assessments, Progress, or Timetable.

DROP POLICY IF EXISTS "enrollments_select" ON public.enrollments;
CREATE POLICY "enrollments_select"
  ON public.enrollments FOR SELECT TO authenticated
  USING (
    private.has_permission('academics.enrollments.view')
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = enrollments.batch_id AND private.can_access_branch(b.branch_id))
    AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = enrollments.student_id AND private.can_access_branch(s.branch_id))
  );

DROP POLICY IF EXISTS "batch_transfers_select" ON public.batch_transfers;
CREATE POLICY "batch_transfers_select"
  ON public.batch_transfers FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.batches.view') OR private.has_permission('academics.enrollments.view'))
    AND EXISTS (
      SELECT 1 FROM public.batches fb
      JOIN public.batches tb ON tb.id = batch_transfers.to_batch_id
      WHERE fb.id = batch_transfers.from_batch_id
        AND private.can_access_branch(fb.branch_id)
        AND private.can_access_branch(tb.branch_id)
    )
  );

DROP POLICY IF EXISTS "timetable_slots_select" ON public.timetable_slots;
CREATE POLICY "timetable_slots_select"
  ON public.timetable_slots FOR SELECT TO authenticated
  USING (
    (private.has_permission('academics.timetable.view') OR trainer_id = (SELECT auth.uid()))
    AND private.can_access_branch(branch_id)
  );

DROP POLICY IF EXISTS "timetable_reschedules_select" ON public.timetable_reschedules;
CREATE POLICY "timetable_reschedules_select"
  ON public.timetable_reschedules FOR SELECT TO authenticated
  USING (
    private.has_permission('academics.timetable.view')
    AND EXISTS (
      SELECT 1 FROM public.timetable_slots ts
      WHERE ts.id = timetable_reschedules.timetable_slot_id
        AND private.can_access_branch(ts.branch_id)
    )
  );

DROP POLICY IF EXISTS "assessments_select" ON public.assessments;
CREATE POLICY "assessments_select"
  ON public.assessments FOR SELECT TO authenticated
  USING (
    private.has_permission('academics.assessments.view')
    AND EXISTS (SELECT 1 FROM public.batches b WHERE b.id = assessments.batch_id AND private.can_access_branch(b.branch_id))
  );

DROP POLICY IF EXISTS "student_module_progress_select" ON public.student_module_progress;
CREATE POLICY "student_module_progress_select"
  ON public.student_module_progress FOR SELECT TO authenticated
  USING (
    private.has_permission('academics.progress.view')
    AND EXISTS (
      SELECT 1 FROM public.enrollments e
      JOIN public.batches b ON b.id = e.batch_id
      WHERE e.id = student_module_progress.enrollment_id
        AND private.can_access_branch(b.branch_id)
    )
  );
