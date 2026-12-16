import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import { evaluateCertificationEligibility, type ProgressFilterInput } from "./schemas";

export interface StudentProgressRow {
  enrollment_id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  batch_id: string;
  batch_code: string;
  batch_name: string;
  course_id: string;
  course_code: string;
  course_title: string;
  enrollment_status: string;
  payment_status: string;
  net_fee_inr: number;
  attendance_marked_count: number;
  attendance_present_count: number;
  attendance_pct: number;
  total_modules: number;
  completed_modules: number;
  module_completion_pct: number;
  assessment_avg_pct: number;
  has_certificate: boolean;
  eligible_for_certificate: boolean;
  eligibility_reasons: string[];
  certificate_number: string | null;
  certificate_issued_on: string | null;
}

export interface ModuleProgressChecklistItem {
  course_module_id: string;
  module_order: number;
  title: string;
  duration_hours: number;
  is_completed: boolean;
  completed_at: string | null;
  notes: string | null;
}

/** Query live student progress view (`student_progress_v`, RLS SECURITY INVOKER) with certificate state. */
export async function listStudentProgress(filters: ProgressFilterInput): Promise<{
  rows: StudentProgressRow[];
  summary: {
    totalEnrollments: number;
    avgAttendancePct: number;
    eligibleCount: number;
    certifiedCount: number;
  };
}> {
  const supabase = await createClient();

  let query = supabase
    .from("student_progress_v")
    .select("*")
    .order("student_name", { ascending: true });

  if (filters.batchId !== "all") {
    query = query.eq("batch_id", filters.batchId);
  }

  const safeSearch = sanitizePostgrestSearch(filters.search);
  if (safeSearch.length > 0) {
    query = query.or(
      `student_code.ilike.%${safeSearch}%,student_name.ilike.%${safeSearch}%,course_title.ilike.%${safeSearch}%,batch_code.ilike.%${safeSearch}%`
    );
  }

  const [{ data, error }, { data: certs }] = await Promise.all([
    query,
    supabase
      .from("student_certificates")
      .select("enrollment_id, certificate_number, issued_on, status")
      .eq("status", "issued"),
  ]);

  if (error) {
    throw new Error(`Failed to load student progress: ${error.message}`);
  }

  const certMap = new Map<string, { certificate_number: string; issued_on: string }>();
  for (const c of (certs ?? []) as Array<{
    enrollment_id: string;
    certificate_number: string;
    issued_on: string;
  }>) {
    certMap.set(c.enrollment_id, {
      certificate_number: c.certificate_number,
      issued_on: c.issued_on,
    });
  }

  const enriched: StudentProgressRow[] = ((data ?? []) as Array<Record<string, unknown>>).map(
    (r) => {
      const attendancePct = Number(r.attendance_pct ?? 0);
      const totalModules = Number(r.total_modules ?? 0);
      const moduleCompletionPct = Number(r.module_completion_pct ?? 0);
      const assessmentAvgPct = Number(r.assessment_avg_pct ?? 0);
      const enrollmentStatus = String(r.enrollment_status ?? "active");
      const cert = certMap.get(String(r.enrollment_id));

      const { eligible, reasons } = evaluateCertificationEligibility({
        enrollmentStatus,
        attendancePct,
        totalModules,
        moduleCompletionPct,
        assessmentAvgPct,
      });

      return {
        enrollment_id: String(r.enrollment_id),
        student_id: String(r.student_id),
        student_code: String(r.student_code),
        student_name: String(r.student_name),
        batch_id: String(r.batch_id),
        batch_code: String(r.batch_code),
        batch_name: String(r.batch_name),
        course_id: String(r.course_id),
        course_code: String(r.course_code),
        course_title: String(r.course_title),
        enrollment_status: enrollmentStatus,
        payment_status: String(r.payment_status ?? "pending"),
        net_fee_inr: Number(r.net_fee_inr ?? 0),
        attendance_marked_count: Number(r.attendance_marked_count ?? 0),
        attendance_present_count: Number(r.attendance_present_count ?? 0),
        attendance_pct: attendancePct,
        total_modules: totalModules,
        completed_modules: Number(r.completed_modules ?? 0),
        module_completion_pct: moduleCompletionPct,
        assessment_avg_pct: assessmentAvgPct,
        has_certificate: Boolean(r.has_certificate) || Boolean(cert),
        eligible_for_certificate: eligible,
        eligibility_reasons: reasons,
        certificate_number: cert?.certificate_number ?? null,
        certificate_issued_on: cert?.issued_on ?? null,
      };
    }
  );

  const filtered = enriched.filter((row) => {
    if (filters.eligibility === "certified") return row.has_certificate;
    if (filters.eligibility === "eligible") return row.eligible_for_certificate && !row.has_certificate;
    if (filters.eligibility === "in_progress") return !row.eligible_for_certificate && !row.has_certificate;
    return true;
  });

  const summary = {
    totalEnrollments: enriched.length,
    avgAttendancePct:
      enriched.length > 0
        ? Math.round(
            (enriched.reduce((acc, r) => acc + r.attendance_pct, 0) / enriched.length) * 100
          ) / 100
        : 0,
    eligibleCount: enriched.filter((r) => r.eligible_for_certificate && !r.has_certificate).length,
    certifiedCount: enriched.filter((r) => r.has_certificate).length,
  };

  return { rows: filtered, summary };
}

/** Load course modules checklist merged with completion ticks for one enrollment. */
export async function getEnrollmentModulesChecklist(enrollmentId: string): Promise<{
  courseTitle: string;
  modules: ModuleProgressChecklistItem[];
} | null> {
  const supabase = await createClient();

  const { data: enrollment, error } = await supabase
    .from("enrollments")
    .select("id, course_id, courses(title)")
    .eq("id", enrollmentId)
    .single();

  if (error || !enrollment) return null;

  const [{ data: courseModules }, { data: progressRows }] = await Promise.all([
    supabase
      .from("course_modules")
      .select("id, module_order, title, duration_hours")
      .eq("course_id", enrollment.course_id)
      .eq("is_active", true)
      .order("module_order", { ascending: true }),
    supabase
      .from("student_module_progress")
      .select("course_module_id, is_completed, completed_at, notes")
      .eq("enrollment_id", enrollmentId),
  ]);

  const progressMap = new Map<
    string,
    { is_completed: boolean; completed_at: string | null; notes: string | null }
  >();
  for (const p of (progressRows ?? []) as Array<{
    course_module_id: string;
    is_completed: boolean;
    completed_at: string | null;
    notes: string | null;
  }>) {
    progressMap.set(p.course_module_id, {
      is_completed: p.is_completed,
      completed_at: p.completed_at,
      notes: p.notes,
    });
  }

  return {
    courseTitle:
      ((enrollment.courses as unknown as { title?: string } | null)?.title) ?? "Course",
    modules: ((courseModules ?? []) as Array<{
      id: string;
      module_order: number;
      title: string;
      duration_hours: number;
    }>).map((m) => {
      const state = progressMap.get(m.id);
      return {
        course_module_id: m.id,
        module_order: m.module_order,
        title: m.title,
        duration_hours: Number(m.duration_hours),
        is_completed: state?.is_completed ?? false,
        completed_at: state?.completed_at ?? null,
        notes: state?.notes ?? null,
      };
    }),
  };
}
