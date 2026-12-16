import { TimetableManager } from "@/components/academics/TimetableManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/rbac";
import { listBatchOptions, listTrainerOptions } from "@/modules/academics/batches/queries";
import { listTimetable } from "@/modules/academics/timetable/queries";
import { timetableFilterSchema } from "@/modules/academics/timetable/schemas";

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (!hasAnyPermission(user, ["academics.timetable.view"])) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view timetables.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = timetableFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    batchId: typeof rawParams.batchId === "string" ? rawParams.batchId : "all",
    trainerId: typeof rawParams.trainerId === "string" ? rawParams.trainerId : "all",
  });

  const [data, batches, trainers] = await Promise.all([
    listTimetable(parsed),
    listBatchOptions(false),
    listTrainerOptions(),
  ]);

  return (
    <div>
      <PageHeader
        title="Timetable Management"
        description="Weekly batch & trainer schedules in IST with automated conflict prevention and reschedule logs."
      />

      <TimetableManager
        slots={data.slots}
        reschedules={data.reschedules}
        batches={batches}
        trainers={trainers}
        batchFilter={parsed.batchId}
        trainerFilter={parsed.trainerId}
        canManage={hasPermission(user, "academics.timetable.manage")}
      />
    </div>
  );
}
