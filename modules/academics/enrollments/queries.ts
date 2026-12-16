import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import type { EnrollmentFilterInput } from "./schemas";

export interface EnrollmentListRow {
  id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  student_phone: string | null;
  batch_id: string;
  batch_code: string;
  batch_name: string;
  course_id: string | null;
  course_code: string | null;
  course_title: string | null;
  branch_name: string | null;
  enrolled_on: string;
  total_fee_inr: number;
  discount_inr: number;
  discount_reason: string | null;
  net_fee_inr: number;
  invoice_id: string | null;
  invoice_reference: string | null;
  payment_status: string;
  status: "active" | "paused" | "completed" | "dropped" | "cancelled";
  cancelled_at: string | null;
  cancellation_reason: string | null;
  notes: string | null;
  created_at: string;
}

export interface EnrollmentHistoryRow {
  id: string;
  enrollment_id: string;
  action: string;
  reason: string | null;
  actor_name: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

interface RawEnrollmentRow {
  id: string;
  student_id: string;
  batch_id: string;
  course_id: string | null;
  enrolled_on: string;
  total_fee_inr: number;
  discount_inr: number;
  discount_reason: string | null;
  net_fee_inr: number;
  invoice_id: string | null;
  invoice_reference: string | null;
  payment_status: string;
  status: "active" | "paused" | "completed" | "dropped" | "cancelled";
  cancelled_at: string | null;
  cancellation_reason: string | null;
  notes: string | null;
  created_at: string;
  students: {
    student_code: string;
    full_name: string;
    phone_normalized: string | null;
    branches: { name: string } | null;
  } | null;
  batches: {
    code: string;
    name: string;
    branches: { name: string } | null;
  } | null;
  courses: { code: string; title: string } | null;
}

/** Query paginated branch-isolated enrollments with student, course, batch, and fee snapshots. */
export async function listEnrollments(filters: EnrollmentFilterInput): Promise<{
  rows: EnrollmentListRow[];
  totalCount: number;
  summary: {
    total: number;
    active: number;
    cancelledOrDropped: number;
    netBillableInr: number;
  };
}> {
  const supabase = await createClient();
  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;

  let query = supabase
    .from("enrollments")
    .select(
      `
      id, student_id, batch_id, course_id, enrolled_on,
      total_fee_inr, discount_inr, discount_reason, net_fee_inr,
      invoice_id, invoice_reference, payment_status, status,
      cancelled_at, cancellation_reason, notes, created_at,
      students!inner (student_code, full_name, phone_normalized, branches (name)),
      batches!inner (code, name, branches (name)),
      courses (code, title)
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  if (filters.batchId !== "all") {
    query = query.eq("batch_id", filters.batchId);
  }
  if (filters.courseId !== "all") {
    query = query.eq("course_id", filters.courseId);
  }
  if (filters.status !== "all") {
    query = query.eq("status", filters.status);
  }
  if (filters.paymentStatus !== "all") {
    query = query.eq("payment_status", filters.paymentStatus);
  }

  const safeSearch = sanitizePostgrestSearch(filters.search);
  if (safeSearch.length > 0) {
    // PostgREST doesn't filter nested fields cleanly in a single top-level .or across relations,
    // so search invoice_reference/notes or filter student IDs matching first.
    const { data: matchingStudents } = await supabase
      .from("students")
      .select("id")
      .or(
        `student_code.ilike.%${safeSearch}%,full_name.ilike.%${safeSearch}%,phone_normalized.ilike.%${safeSearch}%`
      )
      .limit(100);

    const ids = (matchingStudents ?? []).map((s) => s.id);
    if (ids.length > 0) {
      query = query.or(`invoice_reference.ilike.%${safeSearch}%,student_id.in.(${ids.join(",")})`);
    } else {
      query = query.ilike("invoice_reference", `%${safeSearch}%`);
    }
  }

  const [{ data, error, count }, { data: summaryRows }] = await Promise.all([
    query,
    supabase.from("enrollments").select("id, status, net_fee_inr"),
  ]);

  if (error) {
    throw new Error(`Failed to load enrollments: ${error.message}`);
  }

  const rows: EnrollmentListRow[] = ((data ?? []) as unknown as RawEnrollmentRow[]).map((e) => ({
    id: e.id,
    student_id: e.student_id,
    student_code: e.students?.student_code ?? "—",
    student_name: e.students?.full_name ?? "—",
    student_phone: e.students?.phone_normalized ?? null,
    batch_id: e.batch_id,
    batch_code: e.batches?.code ?? "—",
    batch_name: e.batches?.name ?? "—",
    course_id: e.course_id,
    course_code: e.courses?.code ?? null,
    course_title: e.courses?.title ?? null,
    branch_name: e.batches?.branches?.name ?? e.students?.branches?.name ?? null,
    enrolled_on: e.enrolled_on,
    total_fee_inr: Number(e.total_fee_inr ?? 0),
    discount_inr: Number(e.discount_inr ?? 0),
    discount_reason: e.discount_reason,
    net_fee_inr: Number(e.net_fee_inr ?? 0),
    invoice_id: e.invoice_id,
    invoice_reference: e.invoice_reference,
    payment_status: e.payment_status,
    status: e.status,
    cancelled_at: e.cancelled_at,
    cancellation_reason: e.cancellation_reason,
    notes: e.notes,
    created_at: e.created_at,
  }));

  const all = (summaryRows ?? []) as Array<{ id: string; status: string; net_fee_inr: number }>;

  return {
    rows,
    totalCount: count ?? 0,
    summary: {
      total: all.length,
      active: all.filter((e) => e.status === "active").length,
      cancelledOrDropped: all.filter((e) => e.status === "cancelled" || e.status === "dropped").length,
      netBillableInr: all
        .filter((e) => e.status !== "cancelled" && e.status !== "dropped")
        .reduce((sum, e) => sum + Number(e.net_fee_inr ?? 0), 0),
    },
  };
}

/** Load audit/history events for a specific enrollment. */
export async function getEnrollmentHistory(enrollmentId: string): Promise<EnrollmentHistoryRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enrollment_history")
    .select("id, enrollment_id, action, reason, old_data, new_data, created_at, profiles(full_name)")
    .eq("enrollment_id", enrollmentId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to load enrollment history: ${error.message}`);
  }

  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    enrollment_id: String(row.enrollment_id),
    action: String(row.action),
    reason: (row.reason as string | null) ?? null,
    actor_name: ((row.profiles as { full_name?: string } | null)?.full_name) ?? "System",
    old_data: (row.old_data as Record<string, unknown> | null) ?? null,
    new_data: (row.new_data as Record<string, unknown> | null) ?? null,
    created_at: String(row.created_at),
  }));
}
