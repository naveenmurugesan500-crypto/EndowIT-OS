import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import type { BatchFilterInput } from "./schemas";

export interface BatchListRow {
  id: string;
  code: string;
  name: string;
  course_id: string;
  course_code: string | null;
  course_title: string | null;
  course_fee_inr: number;
  trainer_id: string | null;
  trainer_name: string | null;
  branch_id: string | null;
  branch_code: string | null;
  branch_name: string | null;
  start_date: string;
  end_date: string | null;
  schedule_summary: string;
  mode: "offline" | "online" | "hybrid";
  capacity: number;
  enrolled_count: number;
  status: "upcoming" | "ongoing" | "completed" | "cancelled";
  created_at: string;
}

export interface TrainerOption {
  id: string;
  full_name: string;
  role_slug: string;
  branch_id: string | null;
}

export interface BatchOption {
  id: string;
  code: string;
  name: string;
  course_id: string;
  course_code: string | null;
  course_title: string | null;
  course_fee_inr: number;
  branch_id: string | null;
  trainer_id: string | null;
  capacity: number;
  enrolled_count: number;
  status: string;
}

interface RawBatchRow {
  id: string;
  code: string;
  name: string;
  course_id: string;
  trainer_id: string | null;
  branch_id: string | null;
  start_date: string;
  end_date: string | null;
  schedule_summary: string;
  mode: "offline" | "online" | "hybrid";
  capacity: number;
  status: "upcoming" | "ongoing" | "completed" | "cancelled";
  created_at: string;
  courses: { code: string; title: string; base_fee_inr: number } | null;
  profiles: { full_name: string } | null;
  branches: { code: string; name: string } | null;
  enrollments: Array<{ id: string; status: string }> | null;
}

/** Query paginated branch-isolated batches with course, trainer, branch, and live seat occupancy. */
export async function listBatches(filters: BatchFilterInput): Promise<{
  rows: BatchListRow[];
  totalCount: number;
  summary: { total: number; ongoing: number; upcoming: number; seatsUsed: number; seatsTotal: number };
}> {
  const supabase = await createClient();
  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;

  let query = supabase
    .from("batches")
    .select(
      `
      id, code, name, course_id, trainer_id, branch_id, start_date, end_date,
      schedule_summary, mode, capacity, status, created_at,
      courses (code, title, base_fee_inr),
      profiles!batches_trainer_id_fkey (full_name),
      branches (code, name),
      enrollments (id, status)
    `,
      { count: "exact" }
    )
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false })
    .range(from, to);

  const safeSearch = sanitizePostgrestSearch(filters.search);
  if (safeSearch.length > 0) {
    query = query.or(
      `code.ilike.%${safeSearch}%,name.ilike.%${safeSearch}%,schedule_summary.ilike.%${safeSearch}%`
    );
  }

  if (filters.courseId !== "all") {
    query = query.eq("course_id", filters.courseId);
  }
  if (filters.branchId !== "all") {
    query = query.eq("branch_id", filters.branchId);
  }
  if (filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  const [{ data, error, count }, { data: summaryRows }] = await Promise.all([
    query,
    supabase.from("batches").select("id, capacity, status, enrollments(id, status)"),
  ]);

  if (error) {
    throw new Error(`Failed to load batches: ${error.message}`);
  }

  const rows: BatchListRow[] = ((data ?? []) as unknown as RawBatchRow[]).map((b) => ({
    id: b.id,
    code: b.code,
    name: b.name,
    course_id: b.course_id,
    course_code: b.courses?.code ?? null,
    course_title: b.courses?.title ?? null,
    course_fee_inr: Number(b.courses?.base_fee_inr ?? 0),
    trainer_id: b.trainer_id,
    trainer_name: b.profiles?.full_name ?? null,
    branch_id: b.branch_id,
    branch_code: b.branches?.code ?? null,
    branch_name: b.branches?.name ?? null,
    start_date: b.start_date,
    end_date: b.end_date,
    schedule_summary: b.schedule_summary,
    mode: b.mode,
    capacity: b.capacity,
    enrolled_count: (b.enrollments ?? []).filter(
      (e) => e.status === "active" || e.status === "paused"
    ).length,
    status: b.status,
    created_at: b.created_at,
  }));

  const all = (summaryRows ?? []) as unknown as Array<{
    id: string;
    capacity: number;
    status: string;
    enrollments: Array<{ id: string; status: string }> | null;
  }>;

  const activeBatches = all.filter((b) => b.status === "upcoming" || b.status === "ongoing");

  return {
    rows,
    totalCount: count ?? 0,
    summary: {
      total: all.length,
      ongoing: all.filter((b) => b.status === "ongoing").length,
      upcoming: all.filter((b) => b.status === "upcoming").length,
      seatsUsed: activeBatches.reduce(
        (acc, b) =>
          acc +
          (b.enrollments ?? []).filter((e) => e.status === "active" || e.status === "paused").length,
        0
      ),
      seatsTotal: activeBatches.reduce((acc, b) => acc + Number(b.capacity ?? 0), 0),
    },
  };
}

/** Fetch detailed batch view with student roster, eligible transfer targets, and transfer history. */
export async function getBatchDetail(batchId: string) {
  const supabase = await createClient();

  const { data: batch, error: batchErr } = await supabase
    .from("batches")
    .select(
      `
      id, code, name, course_id, trainer_id, branch_id, start_date, end_date,
      schedule_summary, mode, capacity, status, created_at,
      courses (id, code, title, base_fee_inr, duration_weeks),
      profiles!batches_trainer_id_fkey (id, full_name, email),
      branches (id, code, name, city)
    `
    )
    .eq("id", batchId)
    .single();

  if (batchErr || !batch) {
    return null;
  }

  const [{ data: enrollments }, { data: transfers }, { data: siblingBatches }] = await Promise.all([
    supabase
      .from("enrollments")
      .select(
        `
        id, enrolled_on, total_fee_inr, discount_inr, net_fee_inr, payment_status, status,
        students (id, student_code, full_name, phone_normalized, status)
      `
      )
      .eq("batch_id", batchId)
      .order("enrolled_on", { ascending: false }),
    supabase
      .from("batch_transfers")
      .select(
        `
        id, reason, created_at,
        students (id, student_code, full_name),
        from_batch:batches!batch_transfers_from_batch_id_fkey (id, code, name),
        to_batch:batches!batch_transfers_to_batch_id_fkey (id, code, name),
        profiles (full_name)
      `
      )
      .or(`from_batch_id.eq.${batchId},to_batch_id.eq.${batchId}`)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("batches")
      .select("id, code, name, capacity, status, branch_id, enrollments(id, status)")
      .eq("course_id", batch.course_id)
      .neq("id", batchId)
      .in("status", ["upcoming", "ongoing"])
      .order("start_date", { ascending: true }),
  ]);

  return {
    batch,
    enrollments: (enrollments ?? []) as unknown as Array<{
      id: string;
      enrolled_on: string;
      total_fee_inr: number;
      discount_inr: number;
      net_fee_inr: number;
      payment_status: string;
      status: string;
      students: {
        id: string;
        student_code: string;
        full_name: string;
        phone_normalized: string | null;
        status: string;
      } | null;
    }>,
    transfers: (transfers ?? []) as unknown as Array<{
      id: string;
      reason: string | null;
      created_at: string;
      students: { id: string; student_code: string; full_name: string } | null;
      from_batch: { id: string; code: string; name: string } | null;
      to_batch: { id: string; code: string; name: string } | null;
      profiles: { full_name: string } | null;
    }>,
    siblingBatches: ((siblingBatches ?? []) as unknown as Array<{
      id: string;
      code: string;
      name: string;
      capacity: number;
      status: string;
      branch_id: string | null;
      enrollments: Array<{ id: string; status: string }> | null;
    }>).map((sb) => ({
      id: sb.id,
      code: sb.code,
      name: sb.name,
      capacity: sb.capacity,
      enrolled_count: (sb.enrollments ?? []).filter(
        (e) => e.status === "active" || e.status === "paused"
      ).length,
      branch_id: sb.branch_id,
    })),
  };
}

/** Active faculty/trainer options eligible for batch & timetable assignments. */
export async function listTrainerOptions(): Promise<TrainerOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, branch_id, roles!inner(slug)")
    .eq("is_active", true)
    .in("roles.slug", ["trainer", "team_manager", "admin", "super_admin"])
    .order("full_name", { ascending: true });

  if (error) {
    throw new Error(`Failed to load trainers: ${error.message}`);
  }

  return ((data ?? []) as unknown as Array<{
    id: string;
    full_name: string;
    branch_id: string | null;
    roles: { slug: string } | null;
  }>).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    branch_id: row.branch_id,
    role_slug: row.roles?.slug ?? "trainer",
  }));
}

/** Lightweight batch list for Enrollments, Attendance, Timetable, and Assessments selectors. */
export async function listBatchOptions(includeCompleted = false): Promise<BatchOption[]> {
  const supabase = await createClient();
  let query = supabase
    .from("batches")
    .select(
      `
      id, code, name, course_id, branch_id, trainer_id, capacity, status,
      courses (code, title, base_fee_inr),
      enrollments (id, status)
    `
    )
    .order("start_date", { ascending: false });

  if (!includeCompleted) {
    query = query.in("status", ["upcoming", "ongoing"]);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load batch options: ${error.message}`);
  }

  return ((data ?? []) as unknown as Array<{
    id: string;
    code: string;
    name: string;
    course_id: string;
    branch_id: string | null;
    trainer_id: string | null;
    capacity: number;
    status: string;
    courses: { code: string; title: string; base_fee_inr: number } | null;
    enrollments: Array<{ id: string; status: string }> | null;
  }>).map((b) => ({
    id: b.id,
    code: b.code,
    name: b.name,
    course_id: b.course_id,
    course_code: b.courses?.code ?? null,
    course_title: b.courses?.title ?? null,
    course_fee_inr: Number(b.courses?.base_fee_inr ?? 0),
    branch_id: b.branch_id,
    trainer_id: b.trainer_id,
    capacity: b.capacity,
    enrolled_count: (b.enrollments ?? []).filter(
      (e) => e.status === "active" || e.status === "paused"
    ).length,
    status: b.status,
  }));
}
