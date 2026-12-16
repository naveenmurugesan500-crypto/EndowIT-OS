import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import type { AssessmentFilterInput } from "./schemas";

export interface AssessmentListRow {
  id: string;
  batch_id: string;
  batch_code: string;
  batch_name: string;
  course_id: string;
  course_title: string;
  module_id: string | null;
  module_title: string | null;
  title: string;
  assessment_type: string;
  max_marks: number;
  passing_marks: number;
  due_date: string | null;
  instructions: string | null;
  status: string;
  submissions_count: number;
  graded_count: number;
  passed_count: number;
  avg_marks: number;
  created_at: string;
}

export interface GradebookStudentRow {
  student_id: string;
  enrollment_id: string;
  student_code: string;
  student_name: string;
  marks_obtained: number | null;
  status: "pending" | "submitted" | "graded" | "absent" | "retest";
  feedback: string | null;
  graded_at: string | null;
}

/** List paginated batch assessments with live grading & pass metrics. */
export async function listAssessments(filters: AssessmentFilterInput): Promise<{
  rows: AssessmentListRow[];
  totalCount: number;
}> {
  const supabase = await createClient();
  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;

  let query = supabase
    .from("assessments")
    .select(
      `
      id, batch_id, course_id, module_id, title, assessment_type, max_marks, passing_marks,
      due_date, instructions, status, created_at,
      batches!inner (code, name),
      courses (title),
      course_modules (title),
      assessment_submissions (id, marks_obtained, status)
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  const safeSearch = sanitizePostgrestSearch(filters.search);
  if (safeSearch.length > 0) {
    query = query.ilike("title", `%${safeSearch}%`);
  }

  if (filters.batchId !== "all") {
    query = query.eq("batch_id", filters.batchId);
  }
  if (filters.assessmentType !== "all") {
    query = query.eq("assessment_type", filters.assessmentType);
  }

  const { data, error, count } = await query;
  if (error) {
    throw new Error(`Failed to load assessments: ${error.message}`);
  }

  const rows: AssessmentListRow[] = ((data ?? []) as unknown as Array<Record<string, unknown>>).map(
    (a) => {
      const subs =
        (a.assessment_submissions as Array<{
          id: string;
          marks_obtained: number | null;
          status: string;
        }> | null) ?? [];
      const graded = subs.filter((s) => s.status === "graded" && s.marks_obtained !== null);
      const maxMarks = Number(a.max_marks);
      const passingMarks = Number(a.passing_marks);
      const avgMarks =
        graded.length > 0
          ? Math.round(
              (graded.reduce((acc, s) => acc + Number(s.marks_obtained ?? 0), 0) / graded.length) *
                100
            ) / 100
          : 0;

      return {
        id: String(a.id),
        batch_id: String(a.batch_id),
        batch_code: ((a.batches as { code?: string } | null)?.code) ?? "—",
        batch_name: ((a.batches as { name?: string } | null)?.name) ?? "—",
        course_id: String(a.course_id),
        course_title: ((a.courses as { title?: string } | null)?.title) ?? "—",
        module_id: (a.module_id as string | null) ?? null,
        module_title: ((a.course_modules as { title?: string } | null)?.title) ?? null,
        title: String(a.title),
        assessment_type: String(a.assessment_type),
        max_marks: maxMarks,
        passing_marks: passingMarks,
        due_date: (a.due_date as string | null) ?? null,
        instructions: (a.instructions as string | null) ?? null,
        status: String(a.status),
        submissions_count: subs.length,
        graded_count: graded.length,
        passed_count: graded.filter((s) => Number(s.marks_obtained ?? 0) >= passingMarks).length,
        avg_marks: avgMarks,
        created_at: String(a.created_at),
      };
    }
  );

  return { rows, totalCount: count ?? 0 };
}

/** Load assessment gradebook for all enrolled students in the assessment's batch. */
export async function getAssessmentGradebook(assessmentId: string): Promise<{
  assessment: { id: string; title: string; max_marks: number; passing_marks: number };
  students: GradebookStudentRow[];
} | null> {
  const supabase = await createClient();

  const { data: assessment, error } = await supabase
    .from("assessments")
    .select("id, batch_id, title, max_marks, passing_marks")
    .eq("id", assessmentId)
    .single();

  if (error || !assessment) return null;

  const [{ data: enrollments }, { data: submissions }] = await Promise.all([
    supabase
      .from("enrollments")
      .select("id, student_id, students (student_code, full_name)")
      .eq("batch_id", assessment.batch_id)
      .in("status", ["active", "paused", "completed"]),
    supabase
      .from("assessment_submissions")
      .select("student_id, marks_obtained, status, feedback, graded_at")
      .eq("assessment_id", assessmentId),
  ]);

  const subMap = new Map<
    string,
    {
      marks_obtained: number | null;
      status: "pending" | "submitted" | "graded" | "absent" | "retest";
      feedback: string | null;
      graded_at: string | null;
    }
  >();

  for (const s of (submissions ?? []) as Array<{
    student_id: string;
    marks_obtained: number | null;
    status: string;
    feedback: string | null;
    graded_at: string | null;
  }>) {
    subMap.set(s.student_id, {
      marks_obtained: s.marks_obtained !== null ? Number(s.marks_obtained) : null,
      status: s.status as "pending" | "submitted" | "graded" | "absent" | "retest",
      feedback: s.feedback,
      graded_at: s.graded_at,
    });
  }

  const students: GradebookStudentRow[] = (
    (enrollments ?? []) as unknown as Array<{
      id: string;
      student_id: string;
      students: { student_code: string; full_name: string } | null;
    }>
  ).map((enr) => {
    const sub = subMap.get(enr.student_id);
    return {
      student_id: enr.student_id,
      enrollment_id: enr.id,
      student_code: enr.students?.student_code ?? "—",
      student_name: enr.students?.full_name ?? "—",
      marks_obtained: sub?.marks_obtained ?? null,
      status: sub?.status ?? "pending",
      feedback: sub?.feedback ?? null,
      graded_at: sub?.graded_at ?? null,
    };
  });

  return {
    assessment: {
      id: assessment.id,
      title: assessment.title,
      max_marks: Number(assessment.max_marks),
      passing_marks: Number(assessment.passing_marks),
    },
    students,
  };
}
