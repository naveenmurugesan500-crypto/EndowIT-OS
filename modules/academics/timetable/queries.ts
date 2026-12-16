import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { TimetableFilterInput } from "./schemas";

export interface TimetableSlotRow {
  id: string;
  batch_id: string;
  batch_code: string;
  batch_name: string;
  course_title: string | null;
  trainer_id: string;
  trainer_name: string;
  branch_name: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  delivery_mode: string;
  location_or_link: string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
}

export interface TimetableRescheduleRow {
  id: string;
  timetable_slot_id: string;
  batch_code: string | null;
  original_date: string;
  new_date: string;
  new_start_time: string;
  new_end_time: string;
  new_trainer_name: string | null;
  new_location_or_link: string | null;
  reason: string;
  actor_name: string;
  created_at: string;
}

/** Query branch-isolated weekly timetable slots & recent reschedule audit history. */
export async function listTimetable(filters: TimetableFilterInput): Promise<{
  slots: TimetableSlotRow[];
  reschedules: TimetableRescheduleRow[];
}> {
  const supabase = await createClient();

  let slotQuery = supabase
    .from("timetable_slots")
    .select(
      `
      id, batch_id, trainer_id, day_of_week, start_time, end_time, duration_minutes,
      delivery_mode, location_or_link, effective_from, effective_to, is_active,
      batches (code, name, courses(title), branches(name)),
      trainer:profiles!timetable_slots_trainer_id_fkey (full_name)
    `
    )
    .order("day_of_week", { ascending: true })
    .order("start_time", { ascending: true });

  if (filters.batchId !== "all") {
    slotQuery = slotQuery.eq("batch_id", filters.batchId);
  }
  if (filters.trainerId !== "all") {
    slotQuery = slotQuery.eq("trainer_id", filters.trainerId);
  }

  const [{ data: slotData, error: slotErr }, { data: resData }] = await Promise.all([
    slotQuery,
    supabase
      .from("timetable_reschedules")
      .select(
        `
        id, timetable_slot_id, original_date, new_date, new_start_time, new_end_time,
        new_location_or_link, reason, created_at,
        timetable_slots (batches(code)),
        new_trainer:profiles!timetable_reschedules_new_trainer_id_fkey (full_name),
        actor:profiles!timetable_reschedules_rescheduled_by_fkey (full_name)
      `
      )
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (slotErr) {
    throw new Error(`Failed to load timetable: ${slotErr.message}`);
  }

  const slots: TimetableSlotRow[] = ((slotData ?? []) as unknown as Array<Record<string, unknown>>).map(
    (row) => {
      const b = row.batches as {
        code?: string;
        name?: string;
        courses?: { title?: string } | null;
        branches?: { name?: string } | null;
      } | null;
      const t = row.trainer as { full_name?: string } | null;
      return {
        id: String(row.id),
        batch_id: String(row.batch_id),
        batch_code: b?.code ?? "—",
        batch_name: b?.name ?? "—",
        course_title: b?.courses?.title ?? null,
        trainer_id: String(row.trainer_id),
        trainer_name: t?.full_name ?? "—",
        branch_name: b?.branches?.name ?? null,
        day_of_week: Number(row.day_of_week),
        start_time: String(row.start_time),
        end_time: String(row.end_time),
        duration_minutes: Number(row.duration_minutes ?? 0),
        delivery_mode: String(row.delivery_mode),
        location_or_link: String(row.location_or_link),
        effective_from: String(row.effective_from),
        effective_to: (row.effective_to as string | null) ?? null,
        is_active: Boolean(row.is_active),
      };
    }
  );

  const reschedules: TimetableRescheduleRow[] = (
    (resData ?? []) as unknown as Array<Record<string, unknown>>
  ).map((r) => ({
    id: String(r.id),
    timetable_slot_id: String(r.timetable_slot_id),
    batch_code:
      ((r.timetable_slots as { batches?: { code?: string } | null } | null)?.batches?.code) ?? null,
    original_date: String(r.original_date),
    new_date: String(r.new_date),
    new_start_time: String(r.new_start_time),
    new_end_time: String(r.new_end_time),
    new_trainer_name: ((r.new_trainer as { full_name?: string } | null)?.full_name) ?? null,
    new_location_or_link: (r.new_location_or_link as string | null) ?? null,
    reason: String(r.reason),
    actor_name: ((r.actor as { full_name?: string } | null)?.full_name) ?? "Staff",
    created_at: String(r.created_at),
  }));

  return { slots, reschedules };
}
