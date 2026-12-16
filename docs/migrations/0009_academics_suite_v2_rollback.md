# Migration `20261215230000_academics_suite_v2` — Pre-Execution Verification & Rollback / Recovery Guide

## 1. Pre-Execution Checks (Verified Against `fyrvavwiqkgfzhlxkzfy`)
- **Existing Roles Verified**: `super_admin`, `admin`, `team_manager`, `counselor`, `trainer`, `accountant`, `hr_manager`, `placement_officer`, `viewer` (reused; zero duplicate roles created).
- **Existing Constraints Verified**:
  - `enrollments_student_id_batch_id_key` replaced with active-only partial unique index `uq_enrollments_active_student_batch` so cancelled/dropped enrollments can be retried cleanly without breaking active duplicate protection.
  - `enrollments_status_check` extended with `'cancelled'`.
  - `enrollments_discount_le_total_check`, `invoice_id`, `invoice_reference`, and `payment_status` added for Finance ERP compatibility.
  - `student_attendance_enrollment_id_session_date_key` and `student_attendance_status_check` replaced with session-aware partial unique indexes and `'leave'` status.
- **Trigger & Function Dependencies Verified**:
  - Reuses `public.set_updated_at()`, `public.normalize_indian_phone()`, `public.generate_student_code()`, `private.is_active_user()`, `private.has_permission()`, `private.current_role_slug()`.
  - `profiles_guard_branch_privilege` handles both `INSERT` and `UPDATE` (`TG_OP = 'INSERT'` guard prevents unassigned `OLD` record access).
  - Canonical deadlock-free lock order enforced: `batches` (ordered by `id ASC` in transfers) -> `students` -> `enrollments` -> `student_attendance`.
- **RLS & Storage Review**:
  - `private.can_access_branch` grants cross-branch access ONLY to active `super_admin`/`admin` with `can_access_all_branches = true`.
  - `team_manager` and unassigned employees (`branch_id IS NULL`) never receive automatic cross-branch access.
  - `student-documents` bucket is private (`public = false`) with 10 MB limit and branch-verified `<student_id>/<file>` Storage RLS policies.

## 2. Emergency Rollback Procedure (If Rollback Is Required Immediately After Deployment)

> [!CAUTION]
> Run rollback ONLY after taking a database snapshot / confirming no production student/academic rows depend on new columns, or restore from Supabase Point-in-Time Recovery (PITR) if data loss would occur.

```sql
BEGIN;

-- 1. Drop view & transactional RPCs
DROP VIEW IF EXISTS public.student_progress_v;
DROP FUNCTION IF EXISTS public.correct_attendance_tx(UUID, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.upsert_session_attendance_tx(UUID, JSONB);
DROP FUNCTION IF EXISTS public.transfer_student_batch_tx(UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.create_enrollment_tx(UUID, UUID, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, DATE);

-- 2. Drop new triggers & helper functions
DROP TRIGGER IF EXISTS trg_student_attendance_before_write ON public.student_attendance;
DROP FUNCTION IF EXISTS public.student_attendance_before_write();
DROP TRIGGER IF EXISTS trg_timetable_slots_conflict ON public.timetable_slots;
DROP FUNCTION IF EXISTS public.check_timetable_slot_conflicts();
DROP TRIGGER IF EXISTS trg_enrollments_before_write ON public.enrollments;
DROP FUNCTION IF EXISTS public.enrollments_before_write();
DROP TRIGGER IF EXISTS trg_batches_before_write ON public.batches;
DROP FUNCTION IF EXISTS public.batches_before_write();
DROP TRIGGER IF EXISTS trg_students_before_write ON public.students;
DROP FUNCTION IF EXISTS public.students_before_write();
DROP TRIGGER IF EXISTS trg_profiles_guard_branch_privilege ON public.profiles;
DROP FUNCTION IF EXISTS public.profiles_guard_branch_privilege();

-- 3. Drop storage policies & private bucket (only if empty)
DROP POLICY IF EXISTS "student_docs_storage_select" ON storage.objects;
DROP POLICY IF EXISTS "student_docs_storage_insert" ON storage.objects;
DROP POLICY IF EXISTS "student_docs_storage_delete" ON storage.objects;

-- 4. Drop child tables in dependency order
DROP TABLE IF EXISTS public.student_certificates;
DROP TABLE IF EXISTS public.student_module_progress;
DROP TABLE IF EXISTS public.assessment_submissions;
DROP TABLE IF EXISTS public.assessments;
DROP TABLE IF EXISTS public.attendance_corrections;
DROP TABLE IF EXISTS public.timetable_reschedules;
DROP TABLE IF EXISTS public.class_sessions;
DROP TABLE IF EXISTS public.timetable_slots;
DROP TABLE IF EXISTS public.enrollment_history;
DROP TABLE IF EXISTS public.batch_transfers;
DROP TABLE IF EXISTS public.student_activities;
DROP TABLE IF EXISTS public.student_documents;
DROP TABLE IF EXISTS public.course_modules;

-- 5. Remove academics.* RBAC permissions
DELETE FROM public.permissions WHERE code LIKE 'academics.%';

-- 6. Revert private branch helpers
DROP FUNCTION IF EXISTS private.can_access_branch(UUID);
DROP FUNCTION IF EXISTS private.has_all_branch_access();

COMMIT;
```

## 3. Production Recovery via Supabase PITR
For live environments with recorded data, prefer **Supabase Dashboard -> Database -> Backups / Point-in-Time Recovery** to restore directly to the timestamp immediately preceding `20261215230000_academics_suite_v2` execution.
