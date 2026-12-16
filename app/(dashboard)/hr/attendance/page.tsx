import { AttendanceClient } from "@/components/hr/AttendanceClient";
import { listAttendanceData } from "@/modules/hr/attendance/queries";

export const dynamic = "force-dynamic";

export default async function HrAttendancePage(context: {
  searchParams: Promise<{ date?: string; month?: string; branchId?: string }>;
}) {
  const sp = await context.searchParams;
  const data = await listAttendanceData({
    date: sp.date,
    monthYear: sp.month,
    branchId: sp.branchId,
  });

  return (
    <AttendanceClient
      targetDate={data.targetDate}
      targetMonth={data.targetMonth}
      branches={data.branches}
      employees={data.employees}
      myEmployee={data.myEmployee}
      myTodayLog={data.myTodayLog}
      logs={data.logs}
      monthlySummary={data.monthlySummary}
      canManage={data.canManage}
      canSelfClock={data.canSelfClock}
      canExport={data.canExport}
    />
  );
}
