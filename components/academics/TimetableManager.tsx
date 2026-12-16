"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarClock, Clock, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { DateTimeText } from "@/components/shared/DateTimeText";
import { ModalDialog } from "@/components/shared/ModalDialog";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { getISTTodayISO } from "@/lib/utils/date";
import type { BatchOption, TrainerOption } from "@/modules/academics/batches/queries";
import { DELIVERY_MODES, WEEKDAYS } from "@/modules/academics/constants";
import {
  deleteTimetableSlotAction,
  rescheduleTimetableSlotAction,
  upsertTimetableSlotAction,
} from "@/modules/academics/timetable/actions";
import type {
  TimetableRescheduleRow,
  TimetableSlotRow,
} from "@/modules/academics/timetable/queries";
import {
  rescheduleTimetableSlotSchema,
  upsertTimetableSlotSchema,
  type RescheduleTimetableSlotInput,
  type UpsertTimetableSlotInput,
} from "@/modules/academics/timetable/schemas";

interface TimetableManagerProps {
  slots: TimetableSlotRow[];
  reschedules: TimetableRescheduleRow[];
  batches: BatchOption[];
  trainers: TrainerOption[];
  batchFilter: string;
  trainerFilter: string;
  canManage: boolean;
}

export function TimetableManager({
  slots,
  reschedules,
  batches,
  trainers,
  batchFilter,
  trainerFilter,
  canManage,
}: TimetableManagerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [slotModalOpen, setSlotModalOpen] = React.useState(false);
  const [editingSlot, setEditingSlot] = React.useState<TimetableSlotRow | null>(null);
  const [rescheduleSlot, setRescheduleSlot] = React.useState<TimetableSlotRow | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const slotForm = useForm<UpsertTimetableSlotInput>({
    resolver: zodResolver(upsertTimetableSlotSchema) as never,
    defaultValues: {
      slotId: null,
      batchId: batches[0]?.id ?? "",
      trainerId: trainers[0]?.id ?? "",
      dayOfWeek: 1,
      startTime: "10:00",
      endTime: "12:00",
      deliveryMode: "offline",
      locationOrLink: "Room 101",
      effectiveFrom: getISTTodayISO(),
      effectiveTo: "",
      isActive: true,
    },
  });

  const rescheduleForm = useForm<RescheduleTimetableSlotInput>({
    resolver: zodResolver(rescheduleTimetableSlotSchema) as never,
    defaultValues: {
      timetableSlotId: "",
      originalDate: getISTTodayISO(),
      newDate: getISTTodayISO(),
      newStartTime: "14:00",
      newEndTime: "16:00",
      newTrainerId: "",
      newLocationOrLink: "",
      reason: "",
    },
  });

  const pushQuery = React.useCallback(
    (updates: Record<string, string | undefined>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (!v || v === "all") next.delete(k);
        else next.set(k, v);
      }
      router.push(`${pathname}?${next.toString()}`);
    },
    [pathname, router, searchParams]
  );

  const openCreateSlot = () => {
    setEditingSlot(null);
    setServerError(null);
    slotForm.reset({
      slotId: null,
      batchId: batches[0]?.id ?? "",
      trainerId: batches[0]?.trainer_id ?? trainers[0]?.id ?? "",
      dayOfWeek: 1,
      startTime: "10:00",
      endTime: "12:00",
      deliveryMode: "offline",
      locationOrLink: "Room 101",
      effectiveFrom: getISTTodayISO(),
      effectiveTo: "",
      isActive: true,
    });
    setSlotModalOpen(true);
  };

  const openEditSlot = (slot: TimetableSlotRow) => {
    setEditingSlot(slot);
    setServerError(null);
    slotForm.reset({
      slotId: slot.id,
      batchId: slot.batch_id,
      trainerId: slot.trainer_id,
      dayOfWeek: slot.day_of_week,
      startTime: slot.start_time.slice(0, 5),
      endTime: slot.end_time.slice(0, 5),
      deliveryMode: slot.delivery_mode as "offline" | "online" | "hybrid",
      locationOrLink: slot.location_or_link,
      effectiveFrom: slot.effective_from,
      effectiveTo: slot.effective_to ?? "",
      isActive: slot.is_active,
    });
    setSlotModalOpen(true);
  };

  const openReschedule = (slot: TimetableSlotRow) => {
    setRescheduleSlot(slot);
    setServerError(null);
    rescheduleForm.reset({
      timetableSlotId: slot.id,
      originalDate: getISTTodayISO(),
      newDate: getISTTodayISO(),
      newStartTime: slot.start_time.slice(0, 5),
      newEndTime: slot.end_time.slice(0, 5),
      newTrainerId: slot.trainer_id,
      newLocationOrLink: slot.location_or_link,
      reason: "",
    });
  };

  const onSaveSlot = slotForm.handleSubmit(async (values) => {
    setServerError(null);
    const res = await upsertTimetableSlotAction(values);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    setSlotModalOpen(false);
    setEditingSlot(null);
    setFeedback({
      type: "ok",
      message: editingSlot ? "Timetable slot updated." : "Weekly timetable slot added.",
    });
    router.refresh();
  });

  const onSaveReschedule = rescheduleForm.handleSubmit(async (values) => {
    setServerError(null);
    const res = await rescheduleTimetableSlotAction(values);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    setRescheduleSlot(null);
    setFeedback({ type: "ok", message: "Class rescheduled and logged to audit trail." });
    router.refresh();
  });

  const handleDeleteSlot = async (slotId: string) => {
    setFeedback(null);
    const res = await deleteTimetableSlotAction(slotId);
    if (!res.ok) {
      setFeedback({ type: "err", message: res.error });
      return;
    }
    setFeedback({ type: "ok", message: "Timetable slot removed." });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {feedback ? (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={
            feedback.type === "err"
              ? "rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
              : "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800"
          }
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter timetable by batch"
            value={batchFilter}
            onChange={(e) => pushQuery({ batchId: e.target.value })}
            className="w-52"
          >
            <option value="all">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter timetable by trainer"
            value={trainerFilter}
            onChange={(e) => pushQuery({ trainerId: e.target.value })}
            className="w-48"
          >
            <option value="all">All Trainers</option>
            {trainers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </Select>
        </div>

        {canManage ? (
          <Button
            type="button"
            onClick={openCreateSlot}
            disabled={batches.length === 0 || trainers.length === 0}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Weekly Slot
          </Button>
        ) : null}
      </div>

      {/* Weekly 7-Day Grid */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {WEEKDAYS.map((day) => {
          const daySlots = slots.filter((s) => s.day_of_week === day.value);
          return (
            <Card key={day.value} className="flex flex-col">
              <CardHeader className="border-b border-slate-100 pb-2.5">
                <CardTitle className="flex items-center justify-between text-sm">
                  <span>{day.label}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {daySlots.length} slot(s)
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex-1 space-y-2.5 pt-3">
                {daySlots.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">No classes scheduled</p>
                ) : (
                  daySlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-blue-700">
                            {slot.batch_code}
                          </span>
                          <div className="font-semibold text-slate-900">{slot.batch_name}</div>
                        </div>
                        <StatusBadge status={slot.delivery_mode} />
                      </div>

                      <div className="mt-2 space-y-1 text-slate-600">
                        <div className="flex items-center gap-1.5 font-medium text-slate-800">
                          <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)} IST (
                          {slot.duration_minutes}m)
                        </div>
                        <div>Trainer: {slot.trainer_name}</div>
                        <div className="flex items-center gap-1 text-slate-500">
                          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{slot.location_or_link}</span>
                        </div>
                      </div>

                      {canManage ? (
                        <div className="mt-2.5 flex items-center justify-end gap-1 border-t border-slate-200/80 pt-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Reschedule ${slot.batch_code}`}
                            onClick={() => openReschedule(slot)}
                          >
                            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                            Reschedule
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Edit slot ${slot.batch_code}`}
                            onClick={() => openEditSlot(slot)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete slot ${slot.batch_code}`}
                            onClick={() => handleDeleteSlot(slot.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Reschedule History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Reschedule History</CardTitle>
        </CardHeader>
        <CardContent>
          {reschedules.length === 0 ? (
            <p className="text-sm text-slate-500">No timetable reschedules recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Batch</th>
                    <th className="py-2 pr-4">Original Date</th>
                    <th className="py-2 pr-4">New Slot (IST)</th>
                    <th className="py-2 pr-4">Substitute / Location</th>
                    <th className="py-2 pr-4">Reason</th>
                    <th className="py-2">Rescheduled By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reschedules.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-blue-700">
                        {r.batch_code ?? "—"}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        <DateTimeText value={r.original_date} />
                      </td>
                      <td className="py-2.5 pr-4 text-xs font-medium text-slate-900">
                        <DateTimeText value={r.new_date} /> • {r.new_start_time.slice(0, 5)}–
                        {r.new_end_time.slice(0, 5)}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {r.new_trainer_name ?? "Same Trainer"}
                        {r.new_location_or_link ? ` • ${r.new_location_or_link}` : ""}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-700">{r.reason}</td>
                      <td className="py-2.5 text-xs text-slate-500">{r.actor_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Weekly Slot Modal */}
      <ModalDialog
        open={slotModalOpen}
        onClose={() => {
          setSlotModalOpen(false);
          setEditingSlot(null);
        }}
        title={editingSlot ? `Edit Weekly Slot (${editingSlot.batch_code})` : "Add Timetable Slot"}
        description="PostgreSQL conflict trigger blocks overlapping slots for the same trainer or batch."
      >
        <form onSubmit={onSaveSlot} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="tt-batch">Batch *</Label>
              <Select id="tt-batch" {...slotForm.register("batchId")}>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="tt-trainer">Trainer *</Label>
              <Select id="tt-trainer" {...slotForm.register("trainerId")}>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="tt-day">Weekday *</Label>
              <Select id="tt-day" {...slotForm.register("dayOfWeek", { valueAsNumber: true })}>
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="tt-start">Start Time *</Label>
              <Input id="tt-start" type="time" {...slotForm.register("startTime")} />
            </div>
            <div>
              <Label htmlFor="tt-end">End Time *</Label>
              <Input id="tt-end" type="time" {...slotForm.register("endTime")} />
              {slotForm.formState.errors.endTime ? (
                <p className="mt-1 text-xs text-red-600">{slotForm.formState.errors.endTime.message}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="tt-mode">Delivery Mode *</Label>
              <Select id="tt-mode" {...slotForm.register("deliveryMode")}>
                {DELIVERY_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="tt-location">Room / Meeting Link *</Label>
              <Input
                id="tt-location"
                placeholder="Lab 1 or https://meet.google.com/..."
                {...slotForm.register("locationOrLink")}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="tt-from">Effective From *</Label>
              <Input id="tt-from" type="date" {...slotForm.register("effectiveFrom")} />
            </div>
            <div>
              <Label htmlFor="tt-to">Effective Until (Optional)</Label>
              <Input id="tt-to" type="date" {...slotForm.register("effectiveTo")} />
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSlotModalOpen(false);
                setEditingSlot(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={slotForm.formState.isSubmitting}>
              {slotForm.formState.isSubmitting ? "Checking conflicts..." : "Save Slot"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Reschedule Class Modal */}
      <ModalDialog
        open={Boolean(rescheduleSlot)}
        onClose={() => setRescheduleSlot(null)}
        title={
          rescheduleSlot ? `Reschedule — ${rescheduleSlot.batch_code}` : "Reschedule Class"
        }
        description="Logs an audited reschedule record with reason and optional trainer substitution."
      >
        <form onSubmit={onSaveReschedule} className="space-y-4">
          {serverError ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {serverError}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="resch-orig">Original Date (IST) *</Label>
              <Input id="resch-orig" type="date" {...rescheduleForm.register("originalDate")} />
            </div>
            <div>
              <Label htmlFor="resch-new">New Date (IST) *</Label>
              <Input id="resch-new" type="date" {...rescheduleForm.register("newDate")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="resch-start">New Start Time *</Label>
              <Input id="resch-start" type="time" {...rescheduleForm.register("newStartTime")} />
            </div>
            <div>
              <Label htmlFor="resch-end">New End Time *</Label>
              <Input id="resch-end" type="time" {...rescheduleForm.register("newEndTime")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="resch-trainer">Trainer</Label>
              <Select id="resch-trainer" {...rescheduleForm.register("newTrainerId")}>
                <option value="">Keep Assigned Trainer</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="resch-loc">New Location / Link</Label>
              <Input id="resch-loc" {...rescheduleForm.register("newLocationOrLink")} />
            </div>
          </div>

          <div>
            <Label htmlFor="resch-reason">Reschedule Reason *</Label>
            <Textarea
              id="resch-reason"
              rows={2}
              placeholder="Holiday adjustment / Faculty unavailability"
              {...rescheduleForm.register("reason")}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={() => setRescheduleSlot(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={rescheduleForm.formState.isSubmitting}>
              {rescheduleForm.formState.isSubmitting ? "Saving..." : "Confirm Reschedule"}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
