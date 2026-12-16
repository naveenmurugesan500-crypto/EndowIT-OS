import "server-only";
import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";
import type { CourseFilterInput } from "./schemas";

export interface CourseModuleRow {
  id: string;
  course_id: string;
  module_order: number;
  title: string;
  description: string | null;
  duration_hours: number;
  is_active: boolean;
}

export interface CourseListRow {
  id: string;
  code: string;
  title: string;
  category: string;
  duration_weeks: number;
  base_fee_inr: number;
  delivery_mode: "online" | "offline" | "hybrid";
  description: string | null;
  syllabus_summary: string | null;
  syllabus_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  course_modules: CourseModuleRow[];
}

export interface CourseOption {
  id: string;
  code: string;
  title: string;
  base_fee_inr: number;
  delivery_mode: string;
  is_active: boolean;
}

/** Query paginated courses with modules, search, category, delivery mode, and status filters. */
export async function listCourses(filters: CourseFilterInput): Promise<{
  rows: CourseListRow[];
  totalCount: number;
  summary: { total: number; active: number; totalModules: number };
}> {
  const supabase = await createClient();
  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;

  let query = supabase
    .from("courses")
    .select(
      `
      id, code, title, category, duration_weeks, base_fee_inr,
      delivery_mode, description, syllabus_summary, syllabus_url,
      is_active, created_at, updated_at,
      course_modules (
        id, course_id, module_order, title, description, duration_hours, is_active
      )
    `,
      { count: "exact" }
    )
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false })
    .range(from, to);

  const safeSearch = sanitizePostgrestSearch(filters.search);
  if (safeSearch.length > 0) {
    query = query.or(
      `code.ilike.%${safeSearch}%,title.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%`
    );
  }

  if (filters.category !== "all") {
    query = query.eq("category", filters.category);
  }

  if (filters.deliveryMode !== "all") {
    query = query.eq("delivery_mode", filters.deliveryMode);
  }

  if (filters.status === "active") {
    query = query.eq("is_active", true);
  } else if (filters.status === "inactive") {
    query = query.eq("is_active", false);
  }

  const [{ data, error, count }, { data: summaryRows }] = await Promise.all([
    query,
    supabase.from("courses").select("id, is_active, course_modules(id)"),
  ]);

  if (error) {
    throw new Error(`Failed to load courses: ${error.message}`);
  }

  const rows = ((data ?? []) as CourseListRow[]).map((course) => ({
    ...course,
    course_modules: [...(course.course_modules ?? [])].sort(
      (a, b) => a.module_order - b.module_order
    ),
  }));

  const allCourses = (summaryRows ?? []) as Array<{
    id: string;
    is_active: boolean;
    course_modules: Array<{ id: string }> | null;
  }>;

  return {
    rows,
    totalCount: count ?? 0,
    summary: {
      total: allCourses.length,
      active: allCourses.filter((c) => c.is_active).length,
      totalModules: allCourses.reduce((acc, c) => acc + (c.course_modules?.length ?? 0), 0),
    },
  };
}

/** Lightweight active/all course list for dropdown selectors in Batches, Enrollments, Leads. */
export async function listCourseOptions(onlyActive = true): Promise<CourseOption[]> {
  const supabase = await createClient();
  let query = supabase
    .from("courses")
    .select("id, code, title, base_fee_inr, delivery_mode, is_active")
    .order("title", { ascending: true });

  if (onlyActive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Failed to load course options: ${error.message}`);
  }
  return (data ?? []) as CourseOption[];
}
