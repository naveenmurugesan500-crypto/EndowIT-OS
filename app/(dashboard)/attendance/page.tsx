import { AttendanceManager } from "@/components/academics/AttendanceManager";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuth } from "@/lib/auth/session";
import { hasAnyPermission } from "@/lib/permissions/rbac";
import { listAttendanceOverview } from "@/modules/academics/attendance/queries";
import { attendanceFilterSchema } from "@/modules/academics/attendance/schemas";
import { listBatchOptions, listTrainerOptions } from "@/modules/academics/batches/queries";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAuth();

  if (
    !hasAnyPermission(user, [
      "academics.attendance.view",
      "attendance:read",
      "attendance:mark_own",
    ])
  ) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Access Restricted</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          You do not have permission to view student attendance.
        </CardContent>
      </Card>
    );
  }

  const rawParams = await searchParams;
  const parsed = attendanceFilterSchema.parse({
    page: rawParams.page,
    pageSize: rawParams.pageSize,
    search: typeof rawParams.search === "string" ? rawParams.search : "",
    batchId: typeof rawParams.batchId === "string" ? rawParams.batchId : "all",
    dateFrom: typeof rawParams.dateFrom === "string" ? rawParams.dateFrom : "",
    dateTo: typeof rawParams.dateTo === "string" ? rawParams.dateTo : "",
  });

  const [overview, batches, trainers] = await Promise.all([
    listAttendanceOverview(parsed),
    listBatchOptions(true),
    listTrainerOptions(),
  ]);

  return (
    <div>
      <PageHeader
        title="Attendance Management"
        description="Schedule class sessions, bulk mark Present/Absent/Late/Leave, audit corrections, and monitor batch & trainer attendance."
      />

      <AttendanceManager
        sessions={overview.sessions}
        totalCount={overview.totalCount}
        page={parsed.page}
        pageSize={parsed.pageSize}
        batchFilter={parsed.batchId}
        dateFrom={parsed.dateFrom}
        dateTo={parsed.dateTo}
        batches={batches}
        trainers={trainers}
        batchReports={overview.batchReports}
        trainerReports={overview.trainerReports}
        studentReports={overview.studentReports}
        canManage={hasAnyPermission(user, [
          "academics.attendance.manage",
          "attendance:manage",
          "attendance:mark_own",
        ])}
      />
    </div>
  );
}
