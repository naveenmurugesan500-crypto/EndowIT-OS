import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import type { StudentFilterInput } from "./schemas";

export interface StudentListRow {
  id: string;
  student_code: string;
  full_name: string;
  email: string | null;
  phone: string;
  phone_normalized: string | null;
  alternate_phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  address: string | null;
  city: string | null;
  highest_qualification: string | null;
  education_institution: string | null;
  passing_year: number | null;
  branch_id: string | null;
  branch_code: string | null;
  branch_name: string | null;
  lead_id: string | null;
  lead_code: string | null;
  status: "active" | "on_hold" | "completed" | "dropped";
  joined_at: string;
  notes: string | null;
  active_enrollments_count: number;
  created_at: string;
}

export interface StudentDocumentRow {
  id: string;
  student_id: string;
  document_type: string;
  title: string;
  storage_path: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  uploaded_by_name: string | null;
  created_at: string;
}

export interface StudentActivityRow {
  id: string;
  student_id: string;
  activity_type: string;
  summary: string;
  metadata: Record<string, unknown>;
  actor_name: string | null;
  created_at: string;
}

export interface StudentOption {
  id: string;
  student_code: string;
  full_name: string;
  phone_normalized: string | null;
  branch_id: string | null;
  status: string;
}

interface RawStudentRow {
  id: string;
  student_code: string;
  full_name: string;
  email: string | null;
  phone: string;
  phone_normalized: string | null;
  alternate_phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  address: string | null;
  city: string | null;
  highest_qualification: string | null;
  education_institution: string | null;
  passing_year: number | null;
  branch_id: string | null;
  lead_id: string | null;
  status: "active" | "on_hold" | "completed" | "dropped";
  joined_at: string;
  notes: string | null;
  created_at: string;
  branches: { code: string; name: string } | null;
  leads: { lead_code: string } | null;
  enrollments: Array<{ id: string; status: string }> | null;
}

/** Query paginated branch-isolated students with CRM lead linkage and enrollment counts. */
export async function listStudents(filters: StudentFilterInput): Promise<{
  rows: StudentListRow[];
  totalCount: number;
  summary: { total: number; active: number; fromCrm: number; completed: number };
}> {
  const supabase = await createClient();
  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;

  let query = supabase
    .from("students")
    .select(
      `
      id, student_code, full_name, email, phone, phone_normalized, alternate_phone,
      date_of_birth, gender, guardian_name, guardian_phone, address, city,
      highest_qualification, education_institution, passing_year, branch_id,
      lead_id, status, joined_at, notes, created_at,
      branches (code, name),
      leads!students_lead_id_fkey (lead_code),
      enrollments (id, status)
    `,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  const safeSearch = sanitizePostgrestSearch(filters.search);
  if (safeSearch.length > 0) {
    query = query.or(
      `student_code.ilike.%${safeSearch}%,full_name.ilike.%${safeSearch}%,phone.ilike.%${safeSearch}%,phone_normalized.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%,city.ilike.%${safeSearch}%`
    );
  }

  if (filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  if (filters.branchId !== "all") {
    query = query.eq("branch_id", filters.branchId);
  }

  const [{ data, error, count }, { data: summaryRows }] = await Promise.all([
    query,
    supabase.from("students").select("id, status, lead_id"),
  ]);

  if (error) {
    throw new Error(`Failed to load students: ${error.message}`);
  }

  const rows: StudentListRow[] = ((data ?? []) as unknown as RawStudentRow[]).map((r) => ({
    id: r.id,
    student_code: r.student_code,
    full_name: r.full_name,
    email: r.email,
    phone: r.phone,
    phone_normalized: r.phone_normalized,
    alternate_phone: r.alternate_phone,
    date_of_birth: r.date_of_birth,
    gender: r.gender,
    guardian_name: r.guardian_name,
    guardian_phone: r.guardian_phone,
    address: r.address,
    city: r.city,
    highest_qualification: r.highest_qualification,
    education_institution: r.education_institution,
    passing_year: r.passing_year,
    branch_id: r.branch_id,
    branch_code: r.branches?.code ?? null,
    branch_name: r.branches?.name ?? null,
    lead_id: r.lead_id,
    lead_code: r.leads?.lead_code ?? null,
    status: r.status,
    joined_at: r.joined_at,
    notes: r.notes,
    active_enrollments_count: (r.enrollments ?? []).filter((e) => e.status === "active").length,
    created_at: r.created_at,
  }));

  const all = (summaryRows ?? []) as Array<{ id: string; status: string; lead_id: string | null }>;

  return {
    rows,
    totalCount: count ?? 0,
    summary: {
      total: all.length,
      active: all.filter((s) => s.status === "active").length,
      fromCrm: all.filter((s) => Boolean(s.lead_id)).length,
      completed: all.filter((s) => s.status === "completed").length,
    },
  };
}

/** Load complete student profile, CRM lead linkage, enrollments, documents, and activities. */
export async function getStudentProfile(studentId: string) {
  const supabase = await createClient();

  const [
    { data: student, error: studentErr },
    { data: docs },
    { data: activities },
    { data: enrollments },
  ] = await Promise.all([
    supabase
      .from("students")
      .select(
        `
        *,
        branches (id, code, name, city),
        leads!students_lead_id_fkey (id, lead_code, full_name, stage, source, created_at)
      `
      )
      .eq("id", studentId)
      .single(),
    supabase
      .from("student_documents")
      .select("id, student_id, document_type, title, storage_path, mime_type, file_size_bytes, created_at, profiles(full_name)")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false }),
    supabase
      .from("student_activities")
      .select("id, student_id, activity_type, summary, metadata, created_at, profiles(full_name)")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("enrollments")
      .select(
        `
        id, enrolled_on, total_fee_inr, discount_inr, discount_reason, net_fee_inr,
        invoice_reference, payment_status, status,
        courses (id, code, title),
        batches (id, code, name, start_date, status)
      `
      )
      .eq("student_id", studentId)
      .order("enrolled_on", { ascending: false }),
  ]);

  if (studentErr || !student) {
    return null;
  }

  return {
    student,
    documents: ((docs ?? []) as Array<Record<string, unknown>>).map((d) => ({
      id: String(d.id),
      student_id: String(d.student_id),
      document_type: String(d.document_type),
      title: String(d.title),
      storage_path: String(d.storage_path),
      mime_type: (d.mime_type as string | null) ?? null,
      file_size_bytes: (d.file_size_bytes as number | null) ?? null,
      uploaded_by_name: ((d.profiles as { full_name?: string } | null)?.full_name) ?? null,
      created_at: String(d.created_at),
    })) as StudentDocumentRow[],
    activities: ((activities ?? []) as Array<Record<string, unknown>>).map((a) => ({
      id: String(a.id),
      student_id: String(a.student_id),
      activity_type: String(a.activity_type),
      summary: String(a.summary),
      metadata: (a.metadata as Record<string, unknown>) ?? {},
      actor_name: ((a.profiles as { full_name?: string } | null)?.full_name) ?? "System",
      created_at: String(a.created_at),
    })) as StudentActivityRow[],
    enrollments: (enrollments ?? []) as unknown as Array<{
      id: string;
      enrolled_on: string;
      total_fee_inr: number;
      discount_inr: number;
      discount_reason: string | null;
      net_fee_inr: number;
      invoice_reference: string | null;
      payment_status: string;
      status: string;
      courses: { id: string; code: string; title: string } | null;
      batches: { id: string; code: string; name: string; start_date: string; status: string } | null;
    }>,
  };
}

/** Lightweight student selector list (branch-scoped via RLS). */
export async function listStudentOptions(): Promise<StudentOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("students")
    .select("id, student_code, full_name, phone_normalized, branch_id, status")
    .in("status", ["active", "on_hold"])
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    throw new Error(`Failed to load student options: ${error.message}`);
  }
  return (data ?? []) as StudentOption[];
}
