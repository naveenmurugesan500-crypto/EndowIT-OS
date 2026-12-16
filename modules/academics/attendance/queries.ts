import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AttendanceFilterInput } from "./schemas";

export interface ClassSessionRow {
  id: string;
  batch_id: string;
  batch_code: string;
  batch_name: string;
  session_date: string;
  start_time: string | null;
  end_time: string | null;
  topic: string;
  trainer_id: string | null;
  trainer_name: string | null;
  delivery_mode: string;
  location_or_link: string | null;
  status: string;
  marked_count: number;
  present_count: number;
  absent_count: number;
  late_count: number;
  leave_count: number;
}

export interface SessionRosterEntry {
  enrollment_id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  attendance_id: string | null;
  status: "present" | "absent" | "late" | "leave" | null;
  remarks: string | null;
}

export interface BatchAttendanceReportRow {
  batch_id: string;
  batch_code: string;
  batch_name: string;
  sessions_count: number;
  total_marked: number;
  present_or_late: number;
  attendance_pct: number;
}

export interface TrainerAttendanceReportRow {
  trainer_id: string;
  trainer_name: string;
  sessions_count: number;
  total_marked: number;
  present_or_late: number;
  attendance_pct: number;
}

export interface StudentAttendanceReportRow {
  enrollment_id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  batch_code: string;
  marked_count: number;
  present_count: number;
  absent_count: number;
  late_count: number;
  leave_count: number;
  attendance_pct: number;
}

export interface AttendanceCorrectionRow {
  id: string;
  old_status: string;
  new_status: string;
  old_remarks: string | null;
  new_remarks: string | null;
  reason: string;
  actor_name: string;
  created_at: string;
}

/** Query paginated class sessions + batch/trainer/student attendance analytics (RLS-scoped). */
export async function listAttendanceOverview(filters: AttendanceFilterInput): Promise<{
  sessions: ClassSessionRow[];
  totalCount: number;
  batchReports: BatchAttendanceReportRow[];
  trainerReports: TrainerAttendanceReportRow[];
  studentReports: StudentAttendanceReportRow[];
}> {
  const supabase = await createClient();
  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;

  let sessQuery = supabase
    .from("class_sessions")
    .select(
      `
      id, batch_id, session_date, start_time, end_time, topic, trainer_id,
      delivery_mode, location_or_link, status,
      batches!inner (code, name),
      profiles!class_sessions_trainer_id_fkey (full_name),
      student_attendance (id, status)
    `,
      { count: "exact" }
    )
    .order("session_date", { ascending: false })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (filters.batchId !== "all") {
    sessQuery = sessQuery.eq("batch_id", filters.batchId);
  }
  if (filters.dateFrom) {
    sessQuery = sessQuery.gte("session_date", filters.dateFrom);
  }
  if (filters.dateTo) {
    sessQuery = sessQuery.lte("session_date", filters.dateTo);
  }

  let attQuery = supabase
    .from("student_attendance")
    .select(
      `
      id, batch_id, enrollment_id, status, session_date,
      batches (code, name, trainer_id, profiles!batches_trainer_id_fkey(full_name)),
      class_sessions (trainer_id, profiles!class_sessions_trainer_id_fkey(full_name)),
      enrollments (students(id, student_code, full_name))
    `
    )
    .order("session_date", { ascending: false })
    .limit(2000);

  if (filters.batchId !== "all") {
    attQuery = attQuery.eq("batch_id", filters.batchId);
  }

  const [{ data: sessData, error: sessErr, count }, { data: attData }] = await Promise.all([
    sessQuery,
    attQuery,
  ]);

  if (sessErr) {
    throw new Error(`Failed to load class sessions: ${sessErr.message}`);
  }

  const sessions: ClassSessionRow[] = ((sessData ?? []) as unknown as Array<Record<string, unknown>>).map(
    (s) => {
      const att = (s.student_attendance as Array<{ id: string; status: string }> | null) ?? [];
      return {
        id: String(s.id),
        batch_id: String(s.batch_id),
        batch_code: ((s.batches as { code?: string } | null)?.code) ?? "—",
        batch_name: ((s.batches as { name?: string } | null)?.name) ?? "—",
        session_date: String(s.session_date),
        start_time: (s.start_time as string | null) ?? null,
        end_time: (s.end_time as string | null) ?? null,
        topic: String(s.topic),
        trainer_id: (s.trainer_id as string | null) ?? null,
        trainer_name: ((s.profiles as { full_name?: string } | null)?.full_name) ?? null,
        delivery_mode: String(s.delivery_mode),
        location_or_link: (s.location_or_link as string | null) ?? null,
        status: String(s.status),
        marked_count: att.length,
        present_count: att.filter((a) => a.status === "present").length,
        absent_count: att.filter((a) => a.status === "absent").length,
        late_count: att.filter((a) => a.status === "late").length,
        leave_count: att.filter((a) => a.status === "leave" || a.status === "excused").length,
      };
    }
  );

  // Aggregate Batch, Trainer & Student reports from visible attendance rows
  const batchMap = new Map<string, BatchAttendanceReportRow & { sessionSet: Set<string> }>();
  const trainerMap = new Map<string, TrainerAttendanceReportRow & { sessionSet: Set<string> }>();
  const studentMap = new Map<string, StudentAttendanceReportRow>();

  for (const row of (attData ?? []) as unknown as Array<Record<string, unknown>>) {
    const batch = row.batches as {
      code?: string;
      name?: string;
      trainer_id?: string | null;
      profiles?: { full_name?: string } | null;
    } | null;
    const sess = row.class_sessions as {
      trainer_id?: string | null;
      profiles?: { full_name?: string } | null;
    } | null;
    const enr = row.enrollments as {
      students?: { id?: string; student_code?: string; full_name?: string } | null;
    } | null;

    const status = String(row.status);
    const isPresentish = status === "present" || status === "late";
    const batchId = String(row.batch_id);
    const enrollmentId = String(row.enrollment_id);

    // Batch aggregation
    const bItem = batchMap.get(batchId) ?? {
      batch_id: batchId,
      batch_code: batch?.code ?? "—",
      batch_name: batch?.name ?? "—",
      sessions_count: 0,
      total_marked: 0,
      present_or_late: 0,
      attendance_pct: 0,
      sessionSet: new Set<string>(),
    };
    bItem.sessionSet.add(String(row.session_date));
    bItem.total_marked += 1;
    if (isPresentish) bItem.present_or_late += 1;
    bItem.sessions_count = bItem.sessionSet.size;
    bItem.attendance_pct = Math.round((bItem.present_or_late / bItem.total_marked) * 10000) / 100;
    batchMap.set(batchId, bItem);

    // Trainer aggregation
    const trainerId = sess?.trainer_id ?? batch?.trainer_id ?? "unassigned";
    const trainerName =
      sess?.profiles?.full_name ?? batch?.profiles?.full_name ?? "Unassigned Trainer";
    const tItem = trainerMap.get(trainerId) ?? {
      trainer_id: trainerId,
      trainer_name: trainerName,
      sessions_count: 0,
      total_marked: 0,
      present_or_late: 0,
      attendance_pct: 0,
      sessionSet: new Set<string>(),
    };
    tItem.sessionSet.add(`${batchId}:${String(row.session_date)}`);
    tItem.total_marked += 1;
    if (isPresentish) tItem.present_or_late += 1;
    tItem.sessions_count = tItem.sessionSet.size;
    tItem.attendance_pct = Math.round((tItem.present_or_late / tItem.total_marked) * 10000) / 100;
    trainerMap.set(trainerId, tItem);

    // Student aggregation
    if (enr?.students?.id) {
      const sItem = studentMap.get(enrollmentId) ?? {
        enrollment_id: enrollmentId,
        student_id: enr.students.id,
        student_code: enr.students.student_code ?? "—",
        student_name: enr.students.full_name ?? "—",
        batch_code: batch?.code ?? "—",
        marked_count: 0,
        present_count: 0,
        absent_count: 0,
        late_count: 0,
        leave_count: 0,
        attendance_pct: 0,
      };
      sItem.marked_count += 1;
      if (status === "present") sItem.present_count += 1;
      else if (status === "absent") sItem.absent_count += 1;
      else if (status === "late") sItem.late_count += 1;
      else sItem.leave_count += 1;
      const presentEquivalent = sItem.present_count + sItem.late_count;
      sItem.attendance_pct = Math.round((presentEquivalent / sItem.marked_count) * 10000) / 100;
      studentMap.set(enrollmentId, sItem);
    }
  }

  return {
    sessions,
    totalCount: count ?? 0,
    batchReports: Array.from(batchMap.values()).map((b) => ({
      batch_id: b.batch_id,
      batch_code: b.batch_code,
      batch_name: b.batch_name,
      sessions_count: b.sessions_count,
      total_marked: b.total_marked,
      present_or_late: b.present_or_late,
      attendance_pct: b.attendance_pct,
    })),
    trainerReports: Array.from(trainerMap.values()).map((t) => ({
      trainer_id: t.trainer_id,
      trainer_name: t.trainer_name,
      sessions_count: t.sessions_count,
      total_marked: t.total_marked,
      present_or_late: t.present_or_late,
      attendance_pct: t.attendance_pct,
    })),
    studentReports: Array.from(studentMap.values()),
  };
}

/** Load active students in the session's batch merged with any marked attendance for that session. */
export async function getSessionRoster(sessionId: string): Promise<{
  session: ClassSessionRow;
  roster: SessionRosterEntry[];
} | null> {
  const supabase = await createClient();

  const { data: session, error: sessErr } = await supabase
    .from("class_sessions")
    .select(
      `
      id, batch_id, session_date, start_time, end_time, topic, trainer_id,
      delivery_mode, location_or_link, status,
      batches (code, name),
      profiles!class_sessions_trainer_id_fkey (full_name)
    `
    )
    .eq("id", sessionId)
    .single();

  if (sessErr || !session) return null;

  const [{ data: enrollments }, { data: marks }] = await Promise.all([
    supabase
      .from("enrollments")
      .select("id, student_id, students (student_code, full_name)")
      .eq("batch_id", session.batch_id)
      .in("status", ["active", "paused"])
      .order("enrolled_on", { ascending: true }),
    supabase
      .from("student_attendance")
      .select("id, enrollment_id, status, remarks")
      .eq("session_id", sessionId),
  ]);

  const markMap = new Map<
    string,
    { id: string; status: "present" | "absent" | "late" | "leave"; remarks: string | null }
  >();
  for (const m of (marks ?? []) as Array<{
    id: string;
    enrollment_id: string;
    status: string;
    remarks: string | null;
  }>) {
    markMap.set(m.enrollment_id, {
      id: m.id,
      status: (m.status === "excused" ? "leave" : m.status) as "present" | "absent" | "late" | "leave",
      remarks: m.remarks,
    });
  }

  const roster: SessionRosterEntry[] = (
    (enrollments ?? []) as unknown as Array<{
      id: string;
      student_id: string;
      students: { student_code: string; full_name: string } | null;
    }>
  ).map((enr) => {
    const existing = markMap.get(enr.id);
    return {
      enrollment_id: enr.id,
      student_id: enr.student_id,
      student_code: enr.students?.student_code ?? "—",
      student_name: enr.students?.full_name ?? "—",
      attendance_id: existing?.id ?? null,
      status: existing?.status ?? null,
      remarks: existing?.remarks ?? null,
    };
  });

  const s = session as unknown as Record<string, unknown>;
  return {
    session: {
      id: String(s.id),
      batch_id: String(s.batch_id),
      batch_code: ((s.batches as { code?: string } | null)?.code) ?? "—",
      batch_name: ((s.batches as { name?: string } | null)?.name) ?? "—",
      session_date: String(s.session_date),
      start_time: (s.start_time as string | null) ?? null,
      end_time: (s.end_time as string | null) ?? null,
      topic: String(s.topic),
      trainer_id: (s.trainer_id as string | null) ?? null,
      trainer_name: ((s.profiles as { full_name?: string } | null)?.full_name) ?? null,
      delivery_mode: String(s.delivery_mode),
      location_or_link: (s.location_or_link as string | null) ?? null,
      status: String(s.status),
      marked_count: roster.filter((r) => r.attendance_id !== null).length,
      present_count: roster.filter((r) => r.status === "present").length,
      absent_count: roster.filter((r) => r.status === "absent").length,
      late_count: roster.filter((r) => r.status === "late").length,
      leave_count: roster.filter((r) => r.status === "leave").length,
    },
    roster,
  };
}

/** Load correction audit entries for an attendance row. */
export async function getAttendanceCorrections(
  attendanceId: string
): Promise<AttendanceCorrectionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attendance_corrections")
    .select("id, old_status, new_status, old_remarks, new_remarks, reason, created_at, profiles(full_name)")
    .eq("attendance_id", attendanceId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to load attendance corrections: ${error.message}`);
  }

  return ((data ?? []) as Array<Record<string, unknown>>).map((c) => ({
    id: String(c.id),
    old_status: String(c.old_status),
    new_status: String(c.new_status),
    old_remarks: (c.old_remarks as string | null) ?? null,
    new_remarks: (c.new_remarks as string | null) ?? null,
    reason: String(c.reason),
    actor_name: ((c.profiles as { full_name?: string } | null)?.full_name) ?? "Staff",
    created_at: String(c.created_at),
  }));
}
