import "server-only";
import { createClient } from "@/lib/supabase/server";

export interface AcademicsDashboardData {
  kpis: {
    activeCourses: number;
    runningBatches: number;
    activeStudents: number;
    activeEnrollments: number;
    avgAttendancePct: number;
    certificatesIssued: number;
  };
  batchCapacity: Array<{
    id: string;
    code: string;
    name: string;
    courseTitle: string;
    enrolled: number;
    capacity: number;
    status: string;
  }>;
  recentActivities: Array<{
    id: string;
    studentName: string;
    studentCode: string;
    studentId: string;
    activityType: string;
    summary: string;
    createdAt: string;
  }>;
}

/** Aggregate live branch-scoped Academics overview KPIs via RLS. */
export async function getAcademicsDashboardData(): Promise<AcademicsDashboardData> {
  const supabase = await createClient();

  const [
    { count: activeCourses },
    { data: batches },
    { count: activeStudents },
    { data: progressRows },
    { count: certificatesIssued },
    { data: activities },
  ] = await Promise.all([
    supabase.from("courses").select("id", { count: "exact", head: true }).eq("is_active", true),
    supabase
      .from("batches")
      .select("id, code, name, capacity, status, courses(title), enrollments(id, status)")
      .in("status", ["upcoming", "ongoing"])
      .order("start_date", { ascending: true })
      .limit(8),
    supabase.from("students").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("student_progress_v").select("enrollment_id, enrollment_status, attendance_pct"),
    supabase
      .from("student_certificates")
      .select("id", { count: "exact", head: true })
      .eq("status", "issued"),
    supabase
      .from("student_activities")
      .select("id, student_id, activity_type, summary, created_at, students(student_code, full_name)")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const progressList = (progressRows ?? []) as Array<{
    enrollment_id: string;
    enrollment_status: string;
    attendance_pct: number;
  }>;

  const activeEnrollments = progressList.filter(
    (p) => p.enrollment_status === "active"
  ).length;

  const avgAttendancePct =
    progressList.length > 0
      ? Math.round(
          (progressList.reduce((acc, p) => acc + Number(p.attendance_pct ?? 0), 0) /
            progressList.length) *
            100
        ) / 100
      : 0;

  return {
    kpis: {
      activeCourses: activeCourses ?? 0,
      runningBatches: (batches ?? []).length,
      activeStudents: activeStudents ?? 0,
      activeEnrollments,
      avgAttendancePct,
      certificatesIssued: certificatesIssued ?? 0,
    },
    batchCapacity: ((batches ?? []) as unknown as Array<Record<string, unknown>>).map((b) => ({
      id: String(b.id),
      code: String(b.code),
      name: String(b.name),
      courseTitle: ((b.courses as { title?: string } | null)?.title) ?? "—",
      enrolled: ((b.enrollments as Array<{ status: string }> | null) ?? []).filter(
        (e) => e.status === "active" || e.status === "paused"
      ).length,
      capacity: Number(b.capacity ?? 0),
      status: String(b.status),
    })),
    recentActivities: ((activities ?? []) as unknown as Array<Record<string, unknown>>).map((a) => ({
      id: String(a.id),
      studentId: String(a.student_id),
      studentCode: ((a.students as { student_code?: string } | null)?.student_code) ?? "—",
      studentName: ((a.students as { full_name?: string } | null)?.full_name) ?? "Student",
      activityType: String(a.activity_type),
      summary: String(a.summary),
      createdAt: String(a.created_at),
    })),
  };
}
